//! Files: the videos being reviewed, and the review page itself.

use super::state::ServerState;
use axum::body::Body;
use axum::extract::{Path as UrlPath, Request, State};
use axum::http::{StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use notvid_core::folder::is_media;
use tower::ServiceExt;
use tower_http::services::ServeFile;

/// The built review page (`ui/dist`), baked into the binary at compile time.
/// In debug builds rust-embed reads the folder from disk instead, so a fresh
/// `npm run build` shows up without recompiling.
#[derive(rust_embed::RustEmbed)]
#[folder = "../../ui/dist"]
#[allow_missing = true]
struct ReviewPage;

/// A file of the built review page, e.g. the HyperFrames runtime for the stage.
pub fn embedded(path: &str) -> Option<std::borrow::Cow<'static, [u8]>> {
    ReviewPage::get(path).map(|file| file.data)
}

/// `GET /media/{file}`: a video, image or sound from the folder. `ServeFile` handles HTTP
/// Range requests, which the player needs for seeking.
pub async fn video(State(state): State<ServerState>, UrlPath(file): UrlPath<String>, request: Request) -> Response {
    if !is_plain_media_name(&file) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let path = state.store.dir().join(&file);
    match ServeFile::new(path).oneshot(request).await {
        Ok(response) => response.map(Body::new).into_response(),
        // `ServeFile` can't fail (its error type has no values), so this arm never runs.
        Err(never) => match never {},
    }
}

/// Only a video, image or sound directly in the folder: no `..`, no subfolders, no hidden files.
fn is_plain_media_name(file: &str) -> bool {
    !file.is_empty() && !file.starts_with('.') && !file.contains(['/', '\\']) && !file.contains("..") && is_media(file)
}

/// Any other path: a file from the review page, or `index.html`
/// (the page decides what to show from there).
pub async fn review_page(uri: Uri) -> Response {
    let requested = uri.path().trim_start_matches('/');
    let path = if requested.is_empty() || ReviewPage::get(requested).is_none() { "index.html" } else { requested };
    let Some(file) = ReviewPage::get(path) else {
        return (StatusCode::NOT_FOUND, "The review UI isn't built. Run `npm run build` in ui/.").into_response();
    };
    ([(header::CONTENT_TYPE, content_type(path))], file.data).into_response()
}

fn content_type(path: &str) -> String {
    if path.ends_with(".webmanifest") {
        // mime_guess doesn't know this one; browsers want it for "Install app".
        return "application/manifest+json".into();
    }
    mime_guess::from_path(path).first_or_octet_stream().to_string()
}
