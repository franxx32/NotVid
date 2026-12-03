//! `notvid [dir]`: start (or reuse) the server and open the review page.

use super::open_store;
use crate::cli::OpenArgs;
use crate::server::{self, RunningServer, other_server};
use anyhow::{Context, Result};
use std::process::ExitCode;
use std::time::{Duration, Instant};

/// How long to wait for a tab that is still open from the last run to reconnect
/// before opening a new one.
const RECONNECT_WAIT: Duration = Duration::from_millis(3500);

pub async fn run(args: OpenArgs) -> Result<ExitCode> {
    match launch(&args, false).await? {
        Launched::Reused { url } => {
            eprintln!("NotVid is already open for this folder: {url}");
        }
        Launched::Started(server) => {
            eprintln!("NotVid is open at {}  (Ctrl-C or Done on the page to stop)", server.sign_in_url());
            // `select!` waits for whichever comes first.
            tokio::select! {
                result = tokio::signal::ctrl_c() => result?,
                _ = server.state.quit.notified() => eprintln!("NotVid stopped: the reviewer clicked Done."),
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

/// What [`launch`] did.
#[allow(clippy::large_enum_variant)] // there is only ever one of these, so its size doesn't matter
pub enum Launched {
    /// Another `notvid` process already serves this folder.
    Reused { url: String },
    /// We started a server; it runs until this value is dropped.
    Started(RunningServer),
}

/// Start the server, or reuse one already running for this folder, and make
/// sure a review tab is open.
pub async fn launch(args: &OpenArgs, agent_waiting: bool) -> Result<Launched> {
    let store = open_store(args.dir.as_deref())?;

    if let Some(url) = other_server::find_running(&store) {
        if !args.no_open {
            let _ = webbrowser::open(&url);
        }
        return Ok(Launched::Reused { url });
    }

    let server = server::start(store, args.port, agent_waiting).await?;
    if !args.no_open && !wait_for_open_tab(&server).await {
        webbrowser::open(&server.sign_in_url()).context("couldn't open the browser")?;
    }
    Ok(Launched::Started(server))
}

/// A tab from the last run reconnects by itself (same port). Returns true if one did.
async fn wait_for_open_tab(server: &RunningServer) -> bool {
    let deadline = Instant::now() + RECONNECT_WAIT;
    while Instant::now() < deadline {
        if server.state.open_page_count() > 0 {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
    false
}
