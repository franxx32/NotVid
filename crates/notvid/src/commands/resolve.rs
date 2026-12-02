//! `notvid resolve <id> "<message>"`: the agent marks a note fixed.

use super::open_store;
use anyhow::{Context, Result};
use notvid_core::notes;
use std::path::PathBuf;
use std::process::ExitCode;

pub fn run(dir: Option<PathBuf>, id: &str, message: &str) -> Result<ExitCode> {
    let store = open_store(dir.as_deref())?;
    let (which_video, _) = store.update(|project| {
        notes::resolve(project, id, message, "agent")?;
        let video = project.video_with_note(id).context("note vanished")?;
        let latest = video.latest().map(|version| version.v).unwrap_or(0);
        Ok(format!("{} v{latest}", video.file))
    })?;
    println!("✓ {id} marked fixed ({which_video})");
    Ok(ExitCode::SUCCESS)
}
