//! The data in `notvid.json`, as Rust types.
//!
//! These types only describe data. The rules for changing it live in
//! [`crate::notes`], [`crate::session`] and [`crate::folder`].
//!
//! `#[derive(Serialize, Deserialize)]` (from the `serde` crate) makes each type
//! readable from and writable to JSON. `#[serde(rename_all = "camelCase")]` turns
//! Rust's `snake_case` field names into the `camelCase` names the JSON file uses.

mod note;
mod project;
mod video;

// `pub use` re-exports, so other code can write `model::Note`
// instead of `model::note::Note`.
pub use note::{Anchor, Confidence, Note, NoteKind, NoteStatus, Resolution, Shape};
pub use project::{Project, SCHEMA_VERSION, Session, SessionStatus};
pub use video::{MediaKind, Segment, Version, Video};
