//! Watching the folder: a new render or an edit to `notvid.json` updates open pages.

use anyhow::Result;
use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use notvid_core::Store;
use notvid_core::folder::{is_video, sync_folder};
use notvid_core::store::{DATA_DIR, NOTES_FILE};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::broadcast;

/// Keeps watching until dropped.
pub type FolderWatcher = Debouncer<RecommendedWatcher, RecommendedCache>;

/// File events are grouped ("debounced") over this long, so one save is one update.
const DEBOUNCE: Duration = Duration::from_millis(500);

pub fn watch_folder(store: Arc<Store>, changes: broadcast::Sender<u64>) -> Result<FolderWatcher> {
    let dir = store.dir().to_path_buf();
    // `move` hands `store` and `changes` to the closure, which runs on the watcher's thread.
    let mut watcher = new_debouncer(DEBOUNCE, None, move |result: DebounceEventResult| {
        let Ok(events) = result else { return };
        let paths: Vec<&PathBuf> = events.iter().flat_map(|event| &event.paths).collect();
        on_files_changed(&store, &changes, &paths);
    })?;
    watcher.watch(&dir, RecursiveMode::NonRecursive)?;
    Ok(watcher)
}

fn on_files_changed(store: &Store, changes: &broadcast::Sender<u64>, paths: &[&PathBuf]) {
    let mut videos: Vec<PathBuf> = Vec::new();
    let mut notes_file_changed = false;
    for path in paths {
        if is_inside_data_dir(path) {
            continue; // our own files (lock, snapshots, server.json)
        }
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if name == NOTES_FILE {
            notes_file_changed = true;
        } else if !name.starts_with('.') && is_video(name) && !videos.contains(path) {
            videos.push(path.to_path_buf());
        }
    }

    if !videos.is_empty() {
        wait_until_written(&videos);
        let dir = store.dir().to_path_buf();
        if let Ok((_, project)) = store.update(|project| sync_folder(project, &dir)) {
            let _ = changes.send(project.revision);
        }
    } else if notes_file_changed {
        // The agent's CLI changed the notes (e.g. `notvid resolve`).
        if let Ok(project) = store.read() {
            let _ = changes.send(project.revision);
        }
    }
}

fn is_inside_data_dir(path: &Path) -> bool {
    path.components().any(|part| part.as_os_str() == DATA_DIR)
}

/// Wait until the files stop growing, so a render that is still being written
/// isn't read half-done. Gives up after about 84 seconds.
fn wait_until_written(paths: &[PathBuf]) {
    let sizes = || -> Vec<u64> { paths.iter().map(|path| fs::metadata(path).map(|m| m.len()).unwrap_or(0)).collect() };
    let mut last = sizes();
    for _ in 0..120 {
        std::thread::sleep(Duration::from_millis(700));
        let now = sizes();
        if now == last {
            return;
        }
        last = now;
    }
}
