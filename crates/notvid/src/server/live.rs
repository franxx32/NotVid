//! Long-lived connections, using server-sent events (SSE): the server keeps
//! the HTTP response open and writes a small message whenever something happens.

use super::state::{CountWhileAlive, ServerState};
use axum::extract::State;
use axum::response::sse::{Event, KeepAlive, Sse};
use std::convert::Infallible;
use std::time::Duration;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::{Stream, StreamExt};

/// `GET /api/events`: each open review page listens here.
/// It gets `hello` when it connects and `changed` whenever the notes change.
///
/// `impl Stream<…>` means "some stream of SSE events"; `Infallible` means it never fails.
pub async fn page_events(State(state): State<ServerState>) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    // Counted while the page is connected; the CLI uses this to decide whether
    // to open a new tab.
    let connection = CountWhileAlive::new(state.open_pages.clone());

    let hello = Event::default().event("hello").retry(Duration::from_millis(1000)).data("ok");
    let changes = BroadcastStream::new(state.changes.subscribe()).filter_map(move |message| {
        let _keep_counted = &connection; // the stream owns the guard, so it lives as long as the connection
        let revision = message.ok()?;
        Some(Ok(Event::default().event("changed").data(revision.to_string())))
    });
    let stream = tokio_stream::once(Ok(hello)).chain(changes);
    Sse::new(stream).keep_alive(KeepAlive::default())
}

/// `GET /api/agent`: held open by a `review --wait` running in another terminal
/// (see [`super::other_server::hold_agent_lease`]), so the page can show
/// "Agent is waiting". The 1-second keep-alive notices quickly when it goes away.
pub async fn agent_lease(State(state): State<ServerState>) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let page_state = state.clone();
    let lease = CountWhileAlive::new(state.agents_waiting_elsewhere.clone())
        .then(move || page_state.notify_pages_of_current_revision());
    state.notify_pages_of_current_revision();

    let waiting = Event::default().event("waiting").data("ok");
    let stream = tokio_stream::once(Ok(waiting))
        .chain(tokio_stream::pending()) // never ends on its own
        .map(move |event| {
            let _keep_counted = &lease;
            event
        });
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(1)))
}
