//! The whole file: the review session and its videos.

use super::video::Video;
use serde::{Deserialize, Serialize};

/// Bump this when the file format changes in a way old readers can't handle.
pub const SCHEMA_VERSION: u32 = 1;

/// Everything in `notvid.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub schema: u32,
    /// Goes up by one on every write, so readers can tell the file changed.
    pub revision: u64,
    #[serde(default)]
    pub session: Session,
    #[serde(default)]
    pub videos: Vec<Video>,
}

impl Default for Project {
    /// An empty project, used when the folder has no `notvid.json` yet.
    fn default() -> Self {
        Project { schema: SCHEMA_VERSION, revision: 0, session: Session::default(), videos: Vec::new() }
    }
}

impl Project {
    /// The video with this file name, if there is one.
    pub fn video(&self, file: &str) -> Option<&Video> {
        self.videos.iter().find(|video| video.file == file)
    }

    /// The video that holds the note with this id, if any.
    pub fn video_with_note(&self, note_id: &str) -> Option<&Video> {
        self.videos.iter().find(|video| video.has_note(note_id))
    }
}

/// One review round: the reviewer leaves notes, then sends them to the agent.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    /// How many times feedback has been sent. `review --wait` waits for this to go up.
    #[serde(default)]
    pub round: u32,
    #[serde(default)]
    pub status: SessionStatus,
    /// `Option<T>` means "a T, or nothing". `skip_serializing_if` leaves the
    /// field out of the JSON when it is `None`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub submitted_at: Option<String>,
    /// The optional "note for all videos" written in the send dialog.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// "Send to agent" was pressed, but no `review --wait` has printed this round yet.
    /// The next one prints it right away instead of waiting for another.
    #[serde(default, skip_serializing_if = "is_false")]
    pub undelivered: bool,
}

/// `skip_serializing_if` wants a function that takes a reference.
fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionStatus {
    /// The reviewer is still writing notes.
    #[default]
    Reviewing,
    /// The reviewer pressed "Send to agent".
    Submitted,
    /// The reviewer pressed "Done": no more rounds.
    Done,
}
