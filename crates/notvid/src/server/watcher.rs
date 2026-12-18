//! Watching the folder: a new render, an edit to a live composition (HyperFrames or
//! Remotion), or an edit to `notvid.json` updates open pages.
//!
//! A Remotion build can read files outside the folder (`../data/captions.json`); the
//! folders of those files are watched too.

use anyhow::Result;
use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use notvid_core::Store;
use notvid_core::folder::{is_media, prepare_folder, sync_folder};
use notvid_core::remotion;
use notvid_core::store::{DATA_DIR, NOTES_FILE};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::broadcast;

type Watcher = Debouncer<RecommendedWatcher, RecommendedCache>;

/// Keeps watching until dropped.
pub struct FolderWatcher {
    _shared: Arc<Shared>,
}

/// The watcher and the folders outside the reviewed one that it watches.
struct Shared {
    watcher: Mutex<Option<Watcher>>,
    outside: Mutex<HashSet<PathBuf>>,
}

/// File events are grouped ("debounced") over this long, so one save is one update.
const DEBOUNCE: Duration = Duration::from_millis(500);

pub fn watch_folder(store: Arc<Store>, changes: broadcast::Sender<u64>) -> Result<FolderWatcher> {
    let dir = store.dir().to_path_buf();
    let shared = Arc::new(Shared { watcher: Mutex::new(None), outside: Mutex::new(HashSet::new()) });
    // `move` hands these to the closure, which runs on the watcher's thread.
    let (watched, in_callback) = (dir.clone(), shared.clone());
    let mut watcher = new_debouncer(DEBOUNCE, None, move |result: DebounceEventResult| {
        let Ok(events) = result else { return };
        let paths: Vec<&PathBuf> = events.iter().flat_map(|event| &event.paths).collect();
        if on_files_changed(&store, &watched, &changes, &paths) {
            in_callback.watch_outside(&watched);
        }
    })?;
    // Subfolders too: a composition's scenes and assets live in its project's folders.
    watcher.watch(&dir, RecursiveMode::Recursive)?;
    *shared.watcher.lock().unwrap_or_else(|e| e.into_inner()) = Some(watcher);
    shared.watch_outside(&dir);
    Ok(FolderWatcher { _shared: shared })
}

impl Shared {
    /// Watch the folders outside `dir` that Remotion builds read files from.
    fn watch_outside(&self, dir: &Path) {
        let mut folders: Vec<PathBuf> = remotion::find_projects(dir)
            .iter()
            .filter_map(|project| remotion::latest(dir, project))
            .flat_map(|build| build.files_read)
            .filter(|file| !file.starts_with(dir))
            .filter_map(|file| file.parent().map(Path::to_path_buf))
            .collect();
        folders.sort();
        folders.dedup();
        let mut outside = self.outside.lock().unwrap_or_else(|e| e.into_inner());
        let mut watcher = self.watcher.lock().unwrap_or_else(|e| e.into_inner());
        let Some(watcher) = watcher.as_mut() else { return };
        for folder in folders {
            if !outside.contains(&folder) && watcher.watch(&folder, RecursiveMode::NonRecursive).is_ok() {
                outside.insert(folder);
            }
        }
    }
}

/// Returns `true` if it synced the folder.
fn on_files_changed(store: &Store, dir: &Path, changes: &broadcast::Sender<u64>, paths: &[&PathBuf]) -> bool {
    let mut videos: Vec<PathBuf> = Vec::new();
    let mut notes_file_changed = false;
    // Something in a subfolder (or a top-level file that isn't media): maybe a composition changed.
    let mut other_file_changed = false;
    for path in paths {
        let Ok(relative) = path.strip_prefix(dir) else {
            other_file_changed = true; // a file outside that a Remotion build read
            continue;
        };
        if is_hidden_or_skipped(relative) {
            continue; // our own files (lock, snapshots, server.json), HyperFrames' state, packages
        }
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let top_level = relative.components().count() == 1;
        if top_level && name == NOTES_FILE {
            notes_file_changed = true;
        } else if top_level && is_media(name) {
            if !videos.contains(path) {
                videos.push(path.to_path_buf());
            }
        } else {
            other_file_changed = true;
        }
    }

    if !videos.is_empty() || other_file_changed {
        wait_until_written(&videos);
        let dir = store.dir().to_path_buf();
        // Build changed Remotion projects before taking the lock: it takes seconds.
        prepare_folder(&dir);
        if let Ok((_, project)) = store.update(|project| sync_folder(project, &dir)) {
            let _ = changes.send(project.revision);
        }
        return true;
    }
    if notes_file_changed {
        // The agent's CLI changed the notes (e.g. `notvid resolve`).
        if let Ok(project) = store.read() {
            let _ = changes.send(project.revision);
        }
    }
    false
}

/// In a hidden folder (`.notvid`, `.hyperframes`, `.git`), a hidden file, or a folder
/// that isn't part of a film (`node_modules`, `renders`).
fn is_hidden_or_skipped(relative: &Path) -> bool {
    relative.components().any(|part| {
        let part = part.as_os_str().to_string_lossy();
        part.starts_with('.') || part == DATA_DIR || part == "node_modules" || part == "renders"
    })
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
