//! The JSON API the review page uses.
//!
//! Each handler is an `async fn`. axum fills in its arguments from the request:
//! `State(state)` is the [`ServerState`], `Json(body)` parses the request body,
//! `UrlPath(id)` takes `{id}` from the URL.

use super::state::ServerState;
use anyhow::{Context, Result};
use axum::Json;
use axum::extract::{Path as UrlPath, Query, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use base64::Engine;
use notvid_core::composition;
use notvid_core::hyperframes;
use notvid_core::model::{MediaKind, Note, NoteStatus, Project};
use notvid_core::notes::{self, NewNote, NewPosition};
use notvid_core::remotion;
use notvid_core::{Store, report, session};
use serde::Deserialize;
use serde_json::{Value, json};
use std::fs;
use std::path::PathBuf;

// ---------- reading ----------

/// `GET /api/ping`: lets the CLI check that a NotVid server for this folder is running.
pub async fn ping(State(state): State<ServerState>) -> Json<Value> {
    Json(json!({ "app": "notvid", "dir": state.store.dir() }))
}

/// `GET /api/state`: everything the page shows.
pub async fn get_state(State(state): State<ServerState>) -> ApiResult<Json<Value>> {
    let project = state.store.read()?;
    let dir = state.store.dir();
    // Where each Remotion composition's current build plays, on the stage.
    let mut players = serde_json::Map::new();
    for name in remotion::find_projects(dir) {
        let Some(build) = remotion::latest(dir, &name) else { continue };
        for facts in &build.compositions {
            let page = format!(
                "/{}{}/index.html?composition={}",
                super::stage::REMOTION_PATH,
                remotion::build_path(&name, &build),
                facts.id
            );
            players.insert(remotion::entry(&name, &facts.id), Value::String(page));
        }
    }
    let build_errors: Vec<Value> = remotion::build_errors(dir)
        .into_iter()
        .map(|(name, message)| json!({ "project": name, "message": message }))
        .collect();
    Ok(Json(json!({
        "dir": dir,
        "name": state.store.name(),
        "agentWaiting": state.is_agent_waiting(),
        // Where live compositions play from (see `stage.rs`).
        "stage": (state.stage_port != 0).then(|| super::stage::url(state.stage_port)),
        "players": players,
        "buildErrors": build_errors,
        "project": project,
    })))
}

#[derive(Deserialize)]
pub struct FrameQuery {
    /// A composition's entry, e.g. `promo/index.html` or `promo/Reel`.
    file: String,
    /// Seconds.
    t: f64,
}

/// `GET /api/frame?file=promo/index.html&t=12.4`: a PNG of a composition's frame, drawn by
/// HyperFrames or Remotion. The page draws the note's shapes on it and saves it as the snapshot.
pub async fn composition_frame(
    State(state): State<ServerState>,
    Query(query): Query<FrameQuery>,
) -> ApiResult<Response> {
    let project = state.store.read()?;
    let video = project.video(&query.file).filter(|video| video.media == MediaKind::Composition);
    let known = composition::is_entry(&query.file) || remotion::is_entry(&query.file);
    let Some(video) = video.filter(|_| known && query.t.is_finite() && query.t >= 0.0) else {
        return Err(anyhow::anyhow!("{} isn't a composition", query.file).into());
    };
    let fps = video.latest().map(|version| version.fps).filter(|fps| *fps > 0.0).unwrap_or(30.0);
    let dir = state.store.dir().to_path_buf();
    // One folder per request, so two notes saved at once don't share it.
    let out_dir = state.store.data_dir().join("frames").join(next_frame_id().to_string());
    let file = query.file.clone();
    let png = tokio::task::spawn_blocking(move || {
        let png = if composition::is_entry(&file) {
            hyperframes::snapshot_frame(&composition::project_dir(&dir, &file), query.t, &out_dir)
        } else {
            let frame = (query.t * fps + 1e-6).floor() as u64;
            fs::create_dir_all(&out_dir)
                .map_err(anyhow::Error::from)
                .and_then(|_| remotion::still(&dir, &file, frame, &out_dir.join("frame.png")))
        };
        let _ = fs::remove_dir_all(&out_dir);
        png
    })
    .await??;
    Ok(([(header::CONTENT_TYPE, "image/png")], png).into_response())
}

fn next_frame_id() -> u64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    NEXT.fetch_add(1, Ordering::Relaxed)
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
    /// A snapshot made after the note was saved (a composition's frame takes a few seconds).
    snapshot: Option<String>,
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
    let snapshot_png = match &body.snapshot {
        Some(data_url) => Some(decode_data_url(data_url).context("bad snapshot")?),
        None => None,
    };
    change_project(&state, move |project, store| {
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
        if let Some(png) = snapshot_png {
            let note = notes::find_note_mut(project, &id)?;
            note.snapshot = Some(save_snapshot(store, &id, &png)?);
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
#[serde(rename_all = "camelCase")]
pub struct SubmitBody {
    message: Option<String>,
    /// Sent when the page tries again after getting no answer: the round before its first try.
    after_round: Option<u32>,
    /// The folder the page shows. A page that kept trying while NotVid was away may reach
    /// a NotVid that started on the same port for another folder.
    dir: Option<PathBuf>,
}

/// `POST /api/submit`: "Send to agent".
pub async fn submit(State(state): State<ServerState>, Json(body): Json<SubmitBody>) -> ApiResult<Json<Value>> {
    if body.dir.is_some_and(|dir| dir != state.store.dir()) {
        return Err(anyhow::anyhow!("NotVid is open for another folder now. Start it again in this one to send").into());
    }
    let report = change_project(&state, move |project, _| {
        // A round past `after_round` means the first try did arrive; don't send it twice.
        let already_sent = body.after_round.is_some_and(|round| project.session.round > round);
        if !already_sent {
            session::submit(project, body.message);
        }
        Ok(report::build_report(project, true))
    })
    .await?;
    Ok(Json(json!({
        "round": report.round,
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
