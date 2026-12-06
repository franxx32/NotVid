//! Bring `notvid.json` in line with the files in the folder.

use super::files::{FileStamp, hash_file, list_media, media_kind};
use super::remap::{confidence_for_new_render, move_anchor};
use crate::model::{MediaKind, Project, Version, Video};
use crate::probe::{VideoInfo, probe};
use crate::time::now;
use anyhow::Result;
use std::path::Path;

/// Look at the videos, images and sounds in `dir` and record what changed:
/// - a file we haven't seen becomes a new entry,
/// - a file whose bytes changed becomes a new version, and its notes are moved onto it,
/// - a file that disappeared is marked `missing`.
///
/// Returns `true` if the project changed.
pub fn sync_folder(project: &mut Project, dir: &Path) -> Result<bool> {
    let files = list_media(dir)?;
    let mut changed = false;
    for file in &files {
        // `|=` is "or-assign": `changed` stays true once anything changed.
        changed |= sync_file(project, dir, file)?;
    }
    changed |= mark_missing_videos(project, &files);
    Ok(changed)
}

fn sync_file(project: &mut Project, dir: &Path, file: &str) -> Result<bool> {
    let path = dir.join(file);
    let stamp = FileStamp::read(&path)?;
    let media = media_kind(file).unwrap_or_default();
    match project.videos.iter_mut().find(|video| video.file == file) {
        Some(video) => update_video(video, media, &path, stamp),
        None => {
            let first = read_version(1, media, &path, hash_file(&path)?, stamp);
            project.videos.push(Video::new(file.to_string(), media, first));
            Ok(true)
        }
    }
}

fn update_video(video: &mut Video, media: MediaKind, path: &Path, stamp: FileStamp) -> Result<bool> {
    let mut changed = false;
    if video.media != media {
        video.media = media;
        changed = true;
    }
    if video.missing {
        video.missing = false;
        changed = true;
    }
    let Some(last) = video.latest().cloned() else { return Ok(changed) };

    // Same size and modified time: the file wasn't touched. Skip the (slow) hash.
    if last.size == stamp.size && last.mtime == stamp.mtime {
        return Ok(changed);
    }

    let hash = hash_file(path)?;
    if hash == last.hash {
        // Touched but identical: remember the new stamp so we don't hash it again.
        if let Some(latest) = video.versions.last_mut() {
            latest.size = stamp.size;
            latest.mtime = stamp.mtime;
        }
        return Ok(true);
    }

    add_version(video, path, hash, stamp, &last);
    Ok(true)
}

/// A new render: record it as the next version and move every note onto it.
fn add_version(video: &mut Video, path: &Path, hash: String, stamp: FileStamp, previous: &Version) {
    let mut next = read_version(previous.v + 1, video.media, path, hash, stamp);

    // A time map reported with `notvid retime` is used up by this render.
    let time_map = video.pending_time_map.take();
    let confidence = confidence_for_new_render(previous, &next, time_map.is_some());
    if let Some(map) = &time_map {
        next.time_map = Some(map.clone());
        next.time_map_source = Some("agent".into());
    }

    for note in video.notes.iter_mut() {
        let from = note.anchor_for(previous.v);
        let to = move_anchor(note.kind, &from, time_map.as_deref(), confidence, next.fps);
        note.positions.insert(next.v, to);
    }
    video.versions.push(next);
}

fn read_version(v: u32, media: MediaKind, path: &Path, hash: String, stamp: FileStamp) -> Version {
    let info = probe(path, media).unwrap_or_else(|_| VideoInfo::unknown(media));
    Version {
        v,
        hash,
        duration: info.duration,
        fps: info.fps,
        width: info.width,
        height: info.height,
        codec: info.codec,
        seen_at: now(),
        size: stamp.size,
        mtime: stamp.mtime,
        time_map: None,
        time_map_source: None,
    }
}

fn mark_missing_videos(project: &mut Project, files_on_disk: &[String]) -> bool {
    let mut changed = false;
    for video in project.videos.iter_mut() {
        let on_disk = files_on_disk.contains(&video.file);
        if video.missing == on_disk {
            video.missing = !on_disk;
            changed = true;
        }
    }
    changed
}
