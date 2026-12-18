//! Running the HyperFrames CLI. A frame note on a composition needs a picture of
//! that frame, and there is no video file to take it from, so HyperFrames draws it:
//! `hyperframes snapshot <project> --at <seconds>`, about 3 seconds per frame.

use crate::tools::{find_node_tool, find_on_path, run};
use anyhow::{Context, Result};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

/// A snapshot that takes longer than this has hung (HyperFrames' own limit is 170 s).
const SNAPSHOT_TIMEOUT: Duration = Duration::from_secs(200);

/// Draw the frame of the composition in `project` at `seconds` as a PNG, in `out_dir`
/// (emptied first). Returns the PNG's bytes.
pub fn snapshot_frame(project: &Path, seconds: f64, out_dir: &Path) -> Result<Vec<u8>> {
    let _ = fs::remove_dir_all(out_dir);
    fs::create_dir_all(out_dir)?;
    let mut command =
        hyperframes_command().context("can't find HyperFrames: install Node.js, or set NOTVID_HYPERFRAMES")?;
    command
        .arg("snapshot")
        .arg(project)
        .args(["--at", &format!("{seconds:.4}"), "--no-end", "--output"])
        .arg(out_dir)
        .current_dir(project);
    run(command, SNAPSHOT_TIMEOUT, "HyperFrames couldn't draw the frame")?;
    let png = first_frame_in(out_dir).context("HyperFrames saved no frame")?;
    Ok(fs::read(png)?)
}

/// `hyperframes` as a command: `NOTVID_HYPERFRAMES`, else `hyperframes` on PATH,
/// else `npx --yes hyperframes` (which uses the copy npx already has, or fetches it).
fn hyperframes_command() -> Option<Command> {
    if let Some(path) = std::env::var_os("NOTVID_HYPERFRAMES") {
        return Some(Command::new(path));
    }
    if let Some(path) = find_on_path(if cfg!(windows) { "hyperframes.cmd" } else { "hyperframes" }) {
        return Some(Command::new(path));
    }
    let npx = find_node_tool("npx")?;
    let mut command = Command::new(npx);
    command.args(["--yes", "hyperframes"]);
    Some(command)
}

/// `frame-00-at-20s.png`: the still HyperFrames saved.
fn first_frame_in(dir: &Path) -> Option<PathBuf> {
    let mut frames: Vec<PathBuf> = fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|e| e == "png"))
        .collect();
    frames.sort();
    frames.into_iter().next()
}
