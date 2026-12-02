//! `notvid retime <file> --cut 5-10`: the agent reports a timing change before
//! re-rendering, so notes land on the right moment of the new render.

use anyhow::{Context, Result};
use notvid_core::Store;
use notvid_core::folder::sync_folder;
use notvid_core::retime::{TimingChange, record_timing_changes};
use notvid_core::time::timecode;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

pub fn run(
    dir: Option<PathBuf>,
    file: &Path,
    cut: Option<String>,
    insert: Option<String>,
    speed: Option<String>,
) -> Result<ExitCode> {
    let changes = TimingChange::from_flags(cut.as_deref(), insert.as_deref(), speed.as_deref())?;
    let (folder, file_name) = split_folder_and_name(dir, file)?;
    let store = Store::open(&folder)?;
    let folder = store.dir().to_path_buf();

    let (summary, _) = store.update(|project| {
        sync_folder(project, &folder)?;
        let new_duration = record_timing_changes(project, &file_name, &changes)?;
        let latest = project.video(&file_name).and_then(|video| video.latest()).context("no versions")?;
        Ok(format!("v{} → v{}: {} → {}", latest.v, latest.v + 1, timecode(latest.duration), timecode(new_duration)))
    })?;
    println!("✓ Time map saved for the next render ({summary})");
    Ok(ExitCode::SUCCESS)
}

/// `out/intro.mp4` → (`out`, `intro.mp4`). With `--dir`, the file is a name inside it.
fn split_folder_and_name(dir: Option<PathBuf>, file: &Path) -> Result<(PathBuf, String)> {
    if let Some(dir) = dir {
        return Ok((dir, file.to_string_lossy().to_string()));
    }
    match file.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => {
            let name = file.file_name().context("not a file")?;
            Ok((parent.to_path_buf(), name.to_string_lossy().to_string()))
        }
        _ => Ok((PathBuf::from("."), file.to_string_lossy().to_string())),
    }
}
