//! Bring `notvid.json` in line with the files in the folder.

use super::files::{FileStamp, hash_file, list_media, media_kind};
use super::remap::{confidence_for_new_render, move_anchor};
use crate::composition::{self, find_compositions};
use crate::model::{MediaKind, Project, Version, Video};
use crate::probe::{VideoInfo, probe};
use crate::remotion;
use crate::time::now;
use anyhow::Result;
use std::path::{Path, PathBuf};

/// Look at the videos, images, sounds and live compositions (HyperFrames, Remotion) in
/// `dir` and record what changed:
/// - a file we haven't seen becomes a new entry,
/// - a file whose bytes changed becomes a new version, and its notes are moved onto it,
/// - a file that disappeared is marked `missing`.
///
/// A HyperFrames composition counts as one file, its `index.html`; a change to any of its
/// project's files is a new version (see [`crate::composition`]). A Remotion project has an
/// entry per composition, and a new build is a new version (see [`crate::remotion`]).
///
/// A Remotion project that changed is built here, which takes a few seconds: callers that
/// hold the notes lock call [`prepare_folder`] first, outside the lock.
///
/// Returns `true` if the project changed.
pub fn sync_folder(project: &mut Project, dir: &Path) -> Result<bool> {
    let mut entries: Vec<(String, Source)> = list_media(dir)?
        .into_iter()
        .map(|file| {
            let media = media_kind(&file).unwrap_or_default();
            let source = Source::File { media, path: dir.join(&file) };
            (file, source)
        })
        .collect();
    entries.extend(
        find_compositions(dir).into_iter().map(|entry| (entry.clone(), Source::HyperFrames { page: dir.join(&entry) })),
    );
    for name in remotion::find_projects(dir) {
        let Some(build) = current_build(dir, &name) else { continue };
        for facts in &build.compositions {
            let source = Source::Remotion { build: build.clone(), facts: facts.clone() };
            entries.push((remotion::entry(&name, &facts.id), source));
        }
    }
    let mut changed = false;
    for (file, source) in &entries {
        // `|=` is "or-assign": `changed` stays true once anything changed.
        changed |= sync_file(project, file, source)?;
    }
    let names: Vec<String> = entries.into_iter().map(|(file, _)| file).collect();
    changed |= mark_missing_videos(project, &names);
    Ok(changed)
}

/// Build the Remotion projects in `dir` that changed, so a [`sync_folder`] right after
/// finds their builds ready. Slow when something changed; doesn't need the notes lock.
pub fn prepare_folder(dir: &Path) {
    for name in remotion::find_projects(dir) {
        let _ = current_build(dir, &name);
    }
}

/// The project's current build; if building failed, the last one that worked.
fn current_build(dir: &Path, name: &str) -> Option<remotion::Build> {
    match remotion::ensure(dir, name) {
        Ok(build) => Some(build),
        Err(error) => {
            eprintln!("{error:#}");
            remotion::latest(dir, name)
        }
    }
}

/// Where an entry's facts, size and hash come from.
enum Source {
    /// A video, image or sound.
    File { media: MediaKind, path: PathBuf },
    /// A HyperFrames project, by its `index.html`.
    HyperFrames { page: PathBuf },
    /// A composition of a Remotion project's current build.
    Remotion { build: remotion::Build, facts: remotion::CompositionFacts },
}

impl Source {
    fn media(&self) -> MediaKind {
        match self {
            Source::File { media, .. } => *media,
            Source::HyperFrames { .. } | Source::Remotion { .. } => MediaKind::Composition,
        }
    }

    fn stamp(&self) -> Result<FileStamp> {
        match self {
            Source::File { path, .. } => FileStamp::read(path),
            Source::HyperFrames { page } => composition::stamp(parent(page)),
            Source::Remotion { build, .. } => Ok(build.stamp()),
        }
    }

    fn hash(&self) -> Result<String> {
        match self {
            Source::File { path, .. } => hash_file(path),
            Source::HyperFrames { page } => composition::fingerprint(parent(page)),
            Source::Remotion { build, .. } => Ok(build.hash.clone()),
        }
    }

    fn info(&self) -> VideoInfo {
        match self {
            Source::File { media, path } => probe(path, *media).unwrap_or_else(|_| VideoInfo::unknown(*media)),
            Source::HyperFrames { page } => {
                probe(page, MediaKind::Composition).unwrap_or_else(|_| VideoInfo::unknown(MediaKind::Composition))
            }
            Source::Remotion { facts, .. } => VideoInfo {
                duration: facts.duration(),
                fps: facts.fps,
                width: facts.width,
                height: facts.height,
                codec: None,
            },
        }
    }
}

fn parent(page: &Path) -> &Path {
    page.parent().unwrap_or(page)
}

fn sync_file(project: &mut Project, file: &str, source: &Source) -> Result<bool> {
    let stamp = source.stamp()?;
    match project.videos.iter_mut().find(|video| video.file == file) {
        Some(video) => update_video(video, source, stamp),
        None => {
            let first = read_version(1, source, source.hash()?, stamp);
            project.videos.push(Video::new(file.to_string(), source.media(), first));
            Ok(true)
        }
    }
}

fn update_video(video: &mut Video, source: &Source, stamp: FileStamp) -> Result<bool> {
    let media = source.media();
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

    let hash = source.hash()?;
    if hash == last.hash {
        // Touched but identical: remember the new stamp so we don't hash it again.
        if let Some(latest) = video.versions.last_mut() {
            latest.size = stamp.size;
            latest.mtime = stamp.mtime;
        }
        return Ok(true);
    }

    add_version(video, source, hash, stamp, &last);
    Ok(true)
}

/// A new render: record it as the next version and move every note onto it.
fn add_version(video: &mut Video, source: &Source, hash: String, stamp: FileStamp, previous: &Version) {
    let mut next = read_version(previous.v + 1, source, hash, stamp);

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

fn read_version(v: u32, source: &Source, hash: String, stamp: FileStamp) -> Version {
    let info = source.info();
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
