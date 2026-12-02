//! `.notvid/server.json`: the port and token of this folder's server.
//! Another `notvid` run reads it to find and reuse the running server.

use anyhow::Result;
use notvid_core::Store;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerFile {
    pub port: u16,
    /// Process id of the `notvid` that runs the server.
    pub pid: u32,
    pub dir: PathBuf,
    #[serde(default)]
    pub token: String,
}

impl ServerFile {
    pub fn for_this_process(store: &Store, port: u16, token: &str) -> Self {
        ServerFile { port, pid: std::process::id(), dir: store.dir().to_path_buf(), token: token.to_string() }
    }

    /// The file from the last run, if there is one and it can be read.
    pub fn read(store: &Store) -> Option<ServerFile> {
        let text = fs::read_to_string(path(store)).ok()?;
        serde_json::from_str(&text).ok()
    }

    /// Write the file, readable only by you (it holds the token).
    pub fn write(&self, store: &Store) -> Result<()> {
        fs::create_dir_all(store.data_dir())?;
        let path = path(store);
        fs::write(&path, serde_json::to_string(self)?)?;
        // `#[cfg(unix)]`: this block is only compiled on macOS and Linux.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
        }
        Ok(())
    }
}

fn path(store: &Store) -> PathBuf {
    store.data_dir().join("server.json")
}
