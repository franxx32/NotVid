//! The JSON API the review page uses.
//!
//! Each handler is an `async fn`. axum fills in its arguments from the request:
//! `State(state)` is the [`ServerState`], `Json(body)` parses the request body,
//! `UrlPath(id)` takes `{id}` from the URL.

use super::state::ServerState;
use anyhow::{Context, Result};
use axum::Json;
use axum::extract::{Path as UrlPath, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use base64::Engine;
use notvid_core::model::{Note, NoteStatus, Project};
use notvid_core::notes::{self, NewNote, NewPosition};
use notvid_core::{Store, report, session};
use serde::Deserialize;
use serde_json::{Value, json};
use std::fs;

// ---------- reading ----------

/// `GET /api/ping`: lets the CLI check that a NotVid server for this folder is running.
pub async fn ping(State(state): State<ServerState>) -> Json<Value> {
    Json(json!({ "app": "notvid", "dir": state.store.dir() }))
}

/// `GET /api/state`: everything the page shows.
pub async fn get_state(State(state): State<ServerState>) -> ApiResult<Json<Value>> {
    let project = state.store.read()?;
    Ok(Json(json!({
        "dir": state.store.dir(),
        "name": state.store.name(),
        "agentWaiting": state.is_agent_waiting(),
        "project": project,
    })))
}

// ---------- notes ----------

#[derive(Deserialize)]
pub struct CreateNoteBody {
    #[serde(flatten)]
    note: NewNote,
    /// `data:image/png;base64,…`: the frame with the drawing on it.
    snapshot: Option<String>,
}

/// `POST /api/notes`
pub async fn create_note(State(state): State<ServerState>, Json(body): Json<CreateNoteBody>) -> ApiResult<Json<Note>> {
    let snapshot_png = match &body.snapshot {
        Some(data_url) => Some(decode_data_url(data_url).context("bad snapshot")?),
        None => None,
    };
    let note = change_project(&state, move |project, store| {
        let mut note = notes::add_note(project, body.note)?;
        if let Some(png) = snapshot_png {
            let snapshot = save_snapshot(store, &note.id, &png)?;
            notes::find_note_mut(project, &note.id)?.snapshot = Some(snapshot.clone());
            note.snapshot = Some(snapshot);
        }
        Ok(note)
    })
    .await?;
    Ok(Json(note))
}

#[derive(Deserialize)]
pub struct RestoreNoteBody {
    file: String,
    note: Note,
    /// The snapshot it had, as a data URL (the page fetched it before deleting).
    snapshot: Option<String>,
}

/// `POST /api/notes/restore`: undo a delete. Answers with the note, whose id may have changed.
pub async fn restore_note(
    State(state): State<ServerState>,
    Json(body): Json<RestoreNoteBody>,
) -> ApiResult<Json<Note>> {
    let snapshot_png = match &body.snapshot {
        Some(data_url) => Some(decode_data_url(data_url).context("bad snapshot")?),
        None => None,
    };
    let note = change_project(&state, move |project, store| {
        let mut note = body.note;
        note.snapshot = None;
        let mut note = notes::restore_note(project, &body.file, note)?;
        if let Some(png) = snapshot_png {
            let snapshot = save_snapshot(store, &note.id, &png)?;
            notes::find_note_mut(project, &note.id)?.snapshot = Some(snapshot.clone());
            note.snapshot = Some(snapshot);
        }
        Ok(note)
    })
    .await?;
    Ok(Json(note))
}

/// Every field is optional: the page sends only what changed.
#[derive(Deserialize)]
pub struct UpdateNoteBody {
    status: Option<NoteStatus>,
    text: Option<String>,
    /// The version the new position is on (the one the reviewer is looking at).
    version: Option<u32>,
    /// New position: `t` for frame notes, `start` and `end` for range notes.
    t: Option<f64>,
    start: Option<f64>,
    end: Option<f64>,
}

impl UpdateNoteBody {
    fn new_position(&self) -> Result<Option<NewPosition>> {
        let position = match (self.t, self.start, self.end) {
            (None, None, None) => return Ok(None),
            (Some(t), None, None) => NewPosition::Frame { t },
            (None, Some(start), Some(end)) => NewPosition::Range { start, end },
            _ => anyhow::bail!("send `t` for a frame note, or `start` and `end` for a range note"),
        };
        Ok(Some(position))
    }
}

/// `PATCH /api/notes/{id}`
pub async fn update_note(
    State(state): State<ServerState>,
    UrlPath(id): UrlPath<String>,
    Json(body): Json<UpdateNoteBody>,
) -> ApiResult<StatusCode> {
    let position = body.new_position()?;
    change_project(&state, move |project, _| {
        if let Some(status) = body.status {
            notes::set_status(project, &id, status)?;
        }
        if let Some(text) = &body.text {
            notes::edit_text(project, &id, text)?;
        }
        if let Some(position) = position {
            let version = body.version.context("moving a note needs the version it is on")?;
            notes::move_note(project, &id, version, position)?;
        }
        Ok(())
    })
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// `DELETE /api/notes/{id}`
pub async fn delete_note(State(state): State<ServerState>, UrlPath(id): UrlPath<String>) -> ApiResult<StatusCode> {
    change_project(&state, move |project, store| {
        let note = notes::delete_note(project, &id)?;
        if let Some(snapshot) = note.snapshot {
            let _ = fs::remove_file(store.dir().join(snapshot)); // already gone is fine
        }
        Ok(())
    })
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- sending ----------

#[derive(Deserialize)]
pub struct SubmitBody {
    message: Option<String>,
}

/// `POST /api/submit`: "Send to agent".
pub async fn submit(State(state): State<ServerState>, Json(body): Json<SubmitBody>) -> ApiResult<Json<Value>> {
    let report = change_project(&state, move |project, _| {
        session::submit(project, body.message);
        Ok(report::build_report(project, true))
    })
    .await?;
    Ok(Json(json!({
        "open": report.open,
        "videos": report.videos.len(),
        "agentWaiting": state.is_agent_waiting(),
    })))
}

/// `POST /api/done`: the reviewer is finished. A waiting agent is told the review is over
/// (its `review --wait` returns), then NotVid stops.
pub async fn done(State(state): State<ServerState>) -> ApiResult<Json<Value>> {
    let agent_waiting = state.is_agent_waiting();
    if agent_waiting {
        change_project(&state, |project, _| {
            session::finish(project);
            Ok(())
        })
        .await?;
    }
    state.quit_soon();
    Ok(Json(json!({ "agentWaiting": agent_waiting })))
}

// ---------- helpers ----------

/// Change the notes under the file lock, then tell open pages to reload.
///
/// The change runs on a blocking thread, because file locks and disk writes
/// would otherwise hold up the async runtime. `Send + 'static` is what Rust
/// requires of anything moved to another thread.
async fn change_project<T, F>(state: &ServerState, change: F) -> ApiResult<T>
where
    T: Send + 'static,
    F: FnOnce(&mut Project, &Store) -> Result<T> + Send + 'static,
{
    let store = state.store.clone();
    let (result, project) =
        tokio::task::spawn_blocking(move || store.update(|project| change(project, &store))).await??;
    state.notify_pages(project.revision);
    Ok(result)
}

/// Write `.notvid/snapshots/<id>.png`; returns its path relative to the folder.
fn save_snapshot(store: &Store, note_id: &str, png: &[u8]) -> Result<String> {
    fs::create_dir_all(store.snapshots_dir())?;
    let relative = format!(".notvid/snapshots/{note_id}.png");
    fs::write(store.dir().join(&relative), png)?;
    Ok(relative)
}

/// `data:image/png;base64,iVBOR…` → the PNG's bytes.
fn decode_data_url(data_url: &str) -> Result<Vec<u8>> {
    let base64_part = match data_url.split_once(',') {
        Some((_prefix, data)) => data,
        None => data_url,
    };
    Ok(base64::engine::general_purpose::STANDARD.decode(base64_part.trim())?)
}

// ---------- errors ----------

/// Any error from a handler becomes `400 {"error": "…"}`, which the page shows.
pub struct ApiError(anyhow::Error);

pub type ApiResult<T> = Result<T, ApiError>;

/// Lets `?` turn any error into an `ApiError`.
impl<E: Into<anyhow::Error>> From<E> for ApiError {
    fn from(error: E) -> Self {
        ApiError(error.into())
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        // `{:#}` prints the error with its causes: "bad snapshot: Invalid byte…"
        let body = Json(json!({ "error": format!("{:#}", self.0) }));
        (StatusCode::BAD_REQUEST, body).into_response()
    }
}
