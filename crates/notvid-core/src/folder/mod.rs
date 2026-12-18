//! Keeping `notvid.json` in step with the files in the folder.
//!
//! - [`files`]: which files are videos, images or sounds, and how to tell whether one changed.
//! - [`sync`]: new videos, new renders (versions) and missing files.
//! - [`remap`]: moving each note onto a new render.

pub mod files;
mod remap;
mod sync;

pub use files::{is_media, media_kind};
pub use sync::{prepare_folder, sync_folder};
