//! Keeping `notvid.json` in step with the video files in the folder.
//!
//! - [`files`]: which files are videos, and how to tell whether one changed.
//! - [`sync`]: new videos, new renders (versions) and missing files.
//! - [`remap`]: moving each note onto a new render.

pub mod files;
mod remap;
mod sync;

pub use files::is_video;
pub use sync::sync_folder;
