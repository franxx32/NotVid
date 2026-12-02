//! One file per command. Each has a `run` function that returns the exit code.

pub mod guide;
pub mod list;
pub mod open;
pub mod resolve;
pub mod retime;
pub mod review;

use anyhow::Result;
use notvid_core::Store;
use std::path::Path;

/// The folder given on the command line, or the current folder.
fn open_store(dir: Option<&Path>) -> Result<Store> {
    Store::open(dir.unwrap_or(Path::new(".")))
}
