//! `notvid retime <file> --cut 5-10`: the agent reports a timing change before
//! re-rendering, so notes land on the right moment of the new render.

use anyhow::{Context, Result};
use notvid_core::Store;
use notvid_core::composition::{ENTRY_PAGE, find_compositions};
use notvid_core::folder::sync_folder;
use notvid_core::remotion;
use notvid_core::retime::{TimingChange, record_timing_changes};
use notvid_core::store::NOTES_FILE;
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
///
/// A composition's entry has a folder in its name: `promo/index.html` is `promo/index.html`
/// in the folder above, when that's the reviewed folder (see [`composition_in_folder_above`]).
fn split_folder_and_name(dir: Option<PathBuf>, file: &Path) -> Result<(PathBuf, String)> {
    if let Some(dir) = dir {
        return Ok((dir, file.to_string_lossy().to_string()));
    }
    if let Some(found) = composition_in_folder_above(file) {
        return Ok(found);
    }
    match file.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => {
            let name = file.file_name().context("not a file")?;
            Ok((parent.to_path_buf(), name.to_string_lossy().to_string()))
        }
        _ => Ok((PathBuf::from("."), file.to_string_lossy().to_string())),
    }
}

/// `reviews/promo/index.html` → (`reviews`, `promo/index.html`), and the same for a Remotion
/// composition, `reviews/promo/Reel` → (`reviews`, `promo/Reel`), if `reviews` is the reviewed
/// folder: its notes list that composition, or it has no notes yet but finds the project, and the
/// project folder itself has no notes of its own (then the project is the reviewed folder).
fn composition_in_folder_above(file: &Path) -> Option<(PathBuf, String)> {
    let project = file.parent().filter(|parent| !parent.as_os_str().is_empty())?;
    let project_name = project.file_name()?.to_str()?;
    let name = file.file_name()?.to_str()?;
    let entry = format!("{project_name}/{name}");
    let hyperframes = name == ENTRY_PAGE;
    if !hyperframes && !(remotion::is_entry(&entry) && remotion::is_project(project)) {
        return None;
    }
    let above = project
        .parent()
        .map(Path::to_path_buf)
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| PathBuf::from("."));
    let store = Store::open(&above).ok()?;
    let listed = store.read().ok().is_some_and(|notes| notes.video(&entry).is_some());
    let found = if hyperframes {
        find_compositions(store.dir()).contains(&entry)
    } else {
        remotion::find_projects(store.dir()).iter().any(|found| found == project_name)
    };
    let project_has_notes = project.join(NOTES_FILE).is_file();
    (listed || (found && !project_has_notes)).then_some((above, entry))
}
