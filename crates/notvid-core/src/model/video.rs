//! A file under review (a video, an image or a sound) and the renders of it we have seen (its versions).

use super::note::Note;
use serde::{Deserialize, Serialize};

/// One file in the reviewed folder, with its versions and notes. Most are videos;
/// `media` says when it's an image or a sound. (The type and the JSON key keep the
/// name "videos" so files written by older versions still load.)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    /// File name, relative to the reviewed folder.
    pub file: String,
    /// Video, image or audio. Left out of the JSON for videos.
    #[serde(default, skip_serializing_if = "MediaKind::is_video")]
    pub media: MediaKind,
    /// Every render we have seen, oldest first.
    #[serde(default)]
    pub versions: Vec<Version>,
    #[serde(default)]
    pub notes: Vec<Note>,
    /// A timing change reported by `notvid retime`, used for the next render.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pending_time_map: Option<Vec<Segment>>,
    /// The file is no longer in the folder.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub missing: bool,
}

impl Video {
    /// A file seen for the first time.
    pub fn new(file: String, media: MediaKind, first_version: Version) -> Self {
        Video { file, media, versions: vec![first_version], notes: Vec::new(), pending_time_map: None, missing: false }
    }

    /// The newest render, or `None` if we have never seen one.
    pub fn latest(&self) -> Option<&Version> {
        self.versions.last()
    }

    pub fn version(&self, v: u32) -> Option<&Version> {
        self.versions.iter().find(|version| version.v == v)
    }

    pub fn has_note(&self, note_id: &str) -> bool {
        self.notes.iter().any(|note| note.id == note_id)
    }
}

/// What kind of file is under review. It decides which notes make sense:
/// - video: frame notes (with drawings), range notes, whole-file notes;
/// - image: notes on an area (drawings, no time) and whole-file notes;
/// - audio: notes on a moment (a time, no drawing), range notes, whole-file notes;
/// - composition: a HyperFrames project played live, without rendering. Its notes are
///   a video's. The entry's `file` is its `index.html` (`promo/index.html`), and a
///   version is a change to any of the project's files (see [`crate::folder`]).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    #[default]
    Video,
    Image,
    Audio,
    Composition,
}

impl MediaKind {
    pub fn is_video(&self) -> bool {
        *self == MediaKind::Video
    }

    /// "video", "image", "audio", "composition".
    pub fn label(self) -> &'static str {
        match self {
            MediaKind::Video => "video",
            MediaKind::Image => "image",
            MediaKind::Audio => "audio",
            MediaKind::Composition => "composition",
        }
    }

    /// Does it have a timeline (a length, times, ranges)?
    pub fn has_time(self) -> bool {
        self != MediaKind::Image
    }

    /// Does it have a picture to draw on?
    pub fn has_picture(self) -> bool {
        self != MediaKind::Audio
    }
}

/// One render of a file.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    /// 1 for the first render we saw, then 2, 3…
    pub v: u32,
    /// Hash of the file's bytes, to tell a real new render from a touched file.
    /// For a composition, a hash of the project's files.
    pub hash: String,
    /// Length in seconds (0 for images).
    pub duration: f64,
    /// Frames per second (0 for images and audio, which have no frames).
    pub fps: f64,
    /// Picture size in pixels (0 for audio).
    pub width: u32,
    pub height: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codec: Option<String>,
    pub seen_at: String,
    /// File size in bytes. With `mtime`, lets us skip hashing unchanged files.
    #[serde(default)]
    pub size: u64,
    /// Last-modified time, in milliseconds since 1970.
    #[serde(default)]
    pub mtime: i64,
    /// How times in the previous version map into this one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time_map: Option<Vec<Segment>>,
    /// Who reported the time map ("agent").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time_map_source: Option<String>,
}

/// A piece of the old timeline (seconds) and where it lands on the new one.
/// See [`crate::timemap`].
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct Segment {
    /// `[start, end]` on the old render.
    pub old: [f64; 2],
    /// `[start, end]` on the new render.
    pub new: [f64; 2],
}
