//! Talking to a NotVid server that another `notvid` process started for the
//! same folder (say, the reviewer ran `npx notvid`, then the agent ran
//! `notvid review --wait` in another terminal).
//!
//! These use a plain TCP socket with a hand-written HTTP request: two tiny
//! requests don't need an HTTP client library.

use super::security::{TOKEN_HEADER, sign_in_url};
use super::server_file::ServerFile;
use notvid_core::Store;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

/// The sign-in link of a server already running for this folder, if any.
pub fn find_running(store: &Store) -> Option<String> {
    let file = ServerFile::read(store)?;
    let mut socket = connect(file.port, Duration::from_millis(300))?;
    socket.set_read_timeout(Some(Duration::from_millis(800))).ok()?;
    let request = format!("GET /api/ping HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n", file.port);
    socket.write_all(request.as_bytes()).ok()?;
    let mut response = String::new();
    socket.read_to_string(&mut response).ok()?;

    // Make sure it's NotVid, and for this folder (not some other program on that port).
    let folder = store.dir().to_string_lossy();
    let is_ours = response.contains("notvid") && response.contains(folder.as_ref());
    if is_ours { Some(sign_in_url(file.port, &file.token)) } else { None }
}

/// Hold `/api/agent` open on a background thread until this process exits,
/// so the running server's page shows "Agent is waiting".
pub fn hold_agent_lease(store: &Store) {
    let Some(file) = ServerFile::read(store) else { return };
    std::thread::spawn(move || {
        let Some(mut socket) = connect(file.port, Duration::from_millis(500)) else { return };
        let request = format!(
            "GET /api/agent HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n{TOKEN_HEADER}: {}\r\nAccept: text/event-stream\r\n\r\n",
            file.port, file.token
        );
        if socket.write_all(request.as_bytes()).is_err() {
            return;
        }
        // Read (and ignore) the keep-alive messages until the server goes away.
        let mut buffer = [0u8; 512];
        while matches!(socket.read(&mut buffer), Ok(bytes) if bytes > 0) {}
    });
}

fn connect(port: u16, timeout: Duration) -> Option<TcpStream> {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&address, timeout).ok()
}
