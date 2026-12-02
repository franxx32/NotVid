//! The local web server on 127.0.0.1: the review page, its JSON API, live
//! updates and video streaming.
//!
//! - [`state`]: what every request handler can see.
//! - [`routes`]: which URL goes to which handler.
//! - [`security`]: who may talk to the server.
//! - [`api`], [`live`], [`files`]: the handlers.
//! - [`watcher`]: notices new renders in the folder.
//! - [`server_file`]: `.notvid/server.json`, so other `notvid` runs can find this server.
//! - [`other_server`]: talking to a server that another `notvid` process started.

mod api;
mod files;
mod live;
pub mod other_server;
mod routes;
mod security;
mod server_file;
mod state;
mod watcher;

pub use state::ServerState;

use anyhow::Result;
use notvid_core::Store;
use notvid_core::folder::sync_folder;
use server_file::ServerFile;
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::net::TcpListener;

/// Port to try when this folder has never been opened. A fixed port keeps the
/// address (and so the browser's saved theme and installed app) the same.
pub const DEFAULT_PORT: u16 = 4747;

/// A server that is up. Dropping it stops watching the folder.
pub struct RunningServer {
    pub address: SocketAddr,
    pub state: ServerState,
    _watcher: watcher::FolderWatcher,
}

impl RunningServer {
    /// The link to open: it signs the browser in, then shows the review page.
    pub fn sign_in_url(&self) -> String {
        security::sign_in_url(self.address.port(), &self.state.token)
    }
}

/// Start a server for `store`'s folder.
///
/// `port` 0 means "pick one": the port this folder used last (so a tab that is
/// still open reconnects), else [`DEFAULT_PORT`], else any free port.
/// `agent_waiting` is true when started by `review --wait`.
///
/// `async fn` runs on the tokio runtime; `.await` waits for it without blocking a thread.
pub async fn start(store: Store, port: u16, agent_waiting: bool) -> Result<RunningServer> {
    let store = Arc::new(store);
    sync_folder_in_background(store.clone()).await?;

    let previous = ServerFile::read(&store);
    let listener = bind(port, previous.as_ref()).await?;
    let address = listener.local_addr()?;

    // Keep the token across restarts, so a tab that is already signed in keeps working.
    let token = match previous.map(|file| file.token) {
        Some(token) if security::is_strong_token(&token) => token,
        _ => security::new_token()?,
    };

    let state = ServerState::new(store.clone(), address.port(), token, agent_waiting);
    let watcher = watcher::watch_folder(store.clone(), state.changes.clone())?;
    let app = routes::router(state.clone());
    // `tokio::spawn` runs the server in the background, so `start` can return.
    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    ServerFile::for_this_process(&store, address.port(), &state.token).write(&store)?;
    Ok(RunningServer { address, state, _watcher: watcher })
}

/// Hashing big files is slow, so do it on a thread made for blocking work.
async fn sync_folder_in_background(store: Arc<Store>) -> Result<()> {
    tokio::task::spawn_blocking(move || {
        let dir = store.dir().to_path_buf();
        store.update(|project| sync_folder(project, &dir))
    })
    .await??; // the first `?` is "did the thread finish", the second "did the sync work"
    Ok(())
}

async fn bind(port: u16, previous: Option<&ServerFile>) -> Result<TcpListener> {
    let candidates: Vec<u16> =
        if port != 0 { vec![port] } else { previous.map(|file| file.port).into_iter().chain([DEFAULT_PORT]).collect() };
    for candidate in candidates {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", candidate)).await {
            return Ok(listener);
        }
    }
    // All taken: let the system pick a free port.
    Ok(TcpListener::bind(("127.0.0.1", 0)).await?)
}
