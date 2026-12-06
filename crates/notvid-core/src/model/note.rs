//! A reviewer's note: what it says, where it sits, and its status.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// One note on a video.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    /// "n1", "n2"… unique across the whole project.
    pub id: String,
    pub kind: NoteKind,
    /// The version the note was written on.
    pub version: u32,
    /// Where the note sits on `version`. `flatten` writes the anchor's fields
    /// (`t`, `frame`, `start`, `end`) straight into the note's JSON object.
    #[serde(flatten)]
    pub at: Anchor,
    pub text: String,
    /// Drawings on the frame (frame notes only).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub shapes: Vec<Shape>,
    /// PNG of the frame with the drawing, relative to the reviewed folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<String>,
    #[serde(default)]
    pub status: NoteStatus,
    /// Where the note sits on later versions, keyed by version number.
    /// A `BTreeMap` keeps its keys sorted, so "the newest position up to v" is easy to find.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub positions: BTreeMap<u32, Anchor>,
    /// What the agent (or you) said when marking it fixed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolution: Option<Resolution>,
    pub created_at: String,
}

impl Note {
    /// Where this note sits on version `v`.
    pub fn anchor_for(&self, v: u32) -> Anchor {
        if v == self.version {
            return self.at;
        }
        // The newest known position at or before `v`; if there is none, where it was written.
        let newest_known = self.positions.range(..=v).next_back();
        match newest_known {
            Some((_version, anchor)) => *anchor,
            None => self.at,
        }
    }

    pub fn is_open(&self) -> bool {
        self.status == NoteStatus::Open
    }
}

/// What a note is attached to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoteKind {
    /// One frame, optionally with drawings. On an image: an area of the picture
    /// (drawings, no time). On audio: a moment (a time, no drawings).
    Frame,
    /// A start–end span of time (videos and audio).
    Range,
    /// The whole file.
    Video,
}

impl NoteKind {
    pub fn label(self) -> &'static str {
        match self {
            NoteKind::Frame => "frame",
            NoteKind::Range => "range",
            NoteKind::Video => "video",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoteStatus {
    /// Waiting for the agent.
    #[default]
    Open,
    /// The agent says it's done.
    Fixed,
    /// You checked the fix and clicked "Looks good".
    Accepted,
}

/// How sure we are that a note's position on a new version is right.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Confidence {
    /// The video changed but its length didn't; same times.
    Same,
    /// Moved using a time map the agent reported.
    Agent,
    /// The length changed and no time map was reported: please check.
    Unconfirmed,
    /// The moment was cut out of the new version.
    Removed,
}

/// Where a note sits on one version of the video.
/// Frame notes use `t` and `frame`; range notes use `start` and `end`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Anchor {
    /// Time in seconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub t: Option<f64>,
    /// Frame number (counted from 0).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frame: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end: Option<f64>,
    /// `None` on the version the note was written on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub confidence: Option<Confidence>,
}

/// A drawing on a frame. Coordinates are 0–1 fractions of the frame's width and height.
///
/// `tag = "type"` writes the variant name into a `"type"` field,
/// e.g. `{"type": "rect", "x": 0.1, …}`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Shape {
    Pen { points: Vec<[f64; 2]> },
    Circle { x: f64, y: f64, w: f64, h: f64 },
    Rect { x: f64, y: f64, w: f64, h: f64 },
    Arrow { x1: f64, y1: f64, x2: f64, y2: f64 },
}

impl Shape {
    pub fn name(&self) -> &'static str {
        // `{ .. }` means "whatever the fields are, we don't need them here".
        match self {
            Shape::Pen { .. } => "pen",
            Shape::Circle { .. } => "circle",
            Shape::Rect { .. } => "rect",
            Shape::Arrow { .. } => "arrow",
        }
    }
}

/// Who marked a note fixed, and what they said.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Resolution {
    /// "agent" or "you".
    pub by: String,
    pub message: String,
    pub at: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn note_round_trips_with_flattened_anchor() {
        let json = r#"{"id":"n3","kind":"frame","version":3,"t":18.2,"frame":546,"text":"Logo",
            "shapes":[{"type":"rect","x":0.1,"y":0.2,"w":0.3,"h":0.4}],
            "positions":{"4":{"t":13.2,"frame":396,"confidence":"agent"}},"createdAt":"x"}"#;
        let note: Note = serde_json::from_str(json).unwrap();

        assert_eq!(note.at.t, Some(18.2));
        assert_eq!(note.anchor_for(4).t, Some(13.2));
        assert_eq!(note.anchor_for(5).t, Some(13.2), "v5 has no position yet, so v4's is used");
        assert_eq!(note.anchor_for(3).frame, Some(546));

        let back = serde_json::to_string(&note).unwrap();
        assert!(back.contains("\"positions\":{\"4\""));
    }
}
