//! NotVid core: the notes file, video versions and moving notes between renders.
//! Shared by the CLI and the local server. Nothing here knows about HTTP.
//!
//! Where to start reading:
//! - [`model`]: the data in `notvid.json` (projects, videos, versions, notes).
//! - [`store`]: reading and safely writing that file.
//! - [`notes`]: adding, editing, moving and deleting notes.
//! - [`folder`]: noticing new videos and new renders in the folder.
//! - [`composition`], [`hyperframes`] and [`remotion`]: HyperFrames and Remotion projects,
//!   reviewed live without rendering.
//! - [`timemap`] and [`retime`]: how a cut or speed change moves notes.
//! - [`report`]: what the agent reads after "Send to agent".
//!
//! Every function that can fail returns `anyhow::Result<T>`: either `Ok(value)`
//! or `Err(error)`. The `?` after a call means "if this failed, stop here and
//! pass the error up to my caller".

pub mod composition;
pub mod folder;
pub mod hyperframes;
pub mod model;
pub mod notes;
pub mod probe;
pub mod remotion;
pub mod report;
pub mod retime;
pub mod session;
pub mod store;
pub mod time;
pub mod timemap;
pub mod tools;

pub use store::Store;

/// Shared helpers for tests (compiled only for `cargo test`).
#[cfg(test)]
mod test_support {
    use crate::model::{MediaKind, Project, Version, Video};

    /// A project with `intro.mp4`: one version, 24 s at 30 fps.
    pub fn project_with_one_video() -> Project {
        let version = Version {
            v: 1,
            hash: "h".into(),
            duration: 24.0,
            fps: 30.0,
            width: 1920,
            height: 1080,
            codec: None,
            seen_at: String::new(),
            size: 0,
            mtime: 0,
            time_map: None,
            time_map_source: None,
        };
        let mut project = Project::default();
        project.videos.push(Video::new("intro.mp4".into(), MediaKind::Video, version));
        project
    }
}
