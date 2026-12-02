//! A video file and the renders of it we have seen (its versions).

use super::note::Note;
use serde::{Deserialize, Serialize};

/// One video file in the reviewed folder, with its versions and notes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    /// File name, relative to the reviewed folder.
    pub file: String,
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
    /// A video seen for the first time.
    pub fn new(file: String, first_version: Version) -> Self {
        Video { file, versions: vec![first_version], notes: Vec::new(), pending_time_map: None, missing: false }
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

/// One render of a video file.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    /// 1 for the first render we saw, then 2, 3…
    pub v: u32,
    /// Hash of the file's bytes, to tell a real new render from a touched file.
    pub hash: String,
    /// Length in seconds.
    pub duration: f64,
    /// Frames per second.
    pub fps: f64,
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
