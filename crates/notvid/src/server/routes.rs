//! Which URL goes to which handler.

use super::state::ServerState;
use super::{api, files, live, security};
use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::middleware;
use axum::routing::{get, patch, post};
use tower_http::services::ServeDir;

/// Snapshots are PNGs sent inside the JSON of a new note, so allow big bodies.
const MAX_REQUEST_BYTES: usize = 64 * 1024 * 1024;

pub fn router(state: ServerState) -> Router {
    Router::new()
        // The sign-in link older versions printed
        .route("/auth", get(security::old_sign_in_link))
        // JSON API used by the review page
        .route("/api/ping", get(api::ping))
        .route("/api/state", get(api::get_state))
        .route("/api/notes", post(api::create_note))
        .route("/api/notes/restore", post(api::restore_note))
        .route("/api/notes/{id}", patch(api::update_note).delete(api::delete_note))
        .route("/api/submit", post(api::submit))
        .route("/api/done", post(api::done))
        .route("/api/frame", get(api::composition_frame))
        // Long-lived connections (server-sent events)
        .route("/api/events", get(live::page_events))
        .route("/api/agent", get(live::agent_lease))
        // Files
        .route("/media/{file}", get(files::video))
        .nest_service("/snapshots", ServeDir::new(state.store.snapshots_dir()))
        .fallback(files::review_page)
        // Layers wrap every route above. The last one added runs first.
        .layer(DefaultBodyLimit::max(MAX_REQUEST_BYTES))
        .layer(middleware::from_fn_with_state(state.clone(), security::guard))
        .with_state(state)
}
