//! Who may talk to the server.
//!
//! Any web page you visit can send requests to 127.0.0.1, so listening only
//! there isn't enough. Every request passes [`guard`] first:
//!
//! 1. **Host check:** only requests addressed to `127.0.0.1`, `localhost` or
//!    `[::1]` on our port. A DNS-rebinding page arrives with its own host name.
//! 2. **Origin check:** a request sent by another site is refused.
//!
//! There is no sign-in: the server only listens on 127.0.0.1, and the two
//! checks above keep other websites out, so any tab on this machine can open it.

use super::state::ServerState;
use axum::Json;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Redirect, Response};
use serde_json::json;

/// Runs before every request handler (axum calls this "middleware").
pub async fn guard(State(state): State<ServerState>, request: Request, next: Next) -> Response {
    let allowed_hosts = allowed_hosts(state.port);

    let host = header_text(request.headers(), header::HOST.as_str());
    if !allowed_hosts.iter().any(|allowed| allowed == host) {
        return refuse(StatusCode::FORBIDDEN, "NotVid only answers to 127.0.0.1");
    }

    // Browsers send `Origin` with writes and some reads. If it's there, it must be us.
    if request.headers().contains_key(header::ORIGIN) {
        let origin = header_text(request.headers(), header::ORIGIN.as_str());
        let from_us = allowed_hosts.iter().any(|allowed| origin == format!("http://{allowed}"));
        if !from_us {
            return refuse(StatusCode::FORBIDDEN, "requests from other sites are not allowed");
        }
    }

    next.run(request).await
}

/// `GET /auth?token=…`: the sign-in link older versions printed. Bookmarks of it still work.
pub async fn old_sign_in_link() -> Redirect {
    Redirect::to("/")
}

pub fn page_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/")
}

fn allowed_hosts(port: u16) -> [String; 3] {
    [format!("127.0.0.1:{port}"), format!("localhost:{port}"), format!("[::1]:{port}")]
}

/// A header's value as text, or "" if it's missing or not text.
fn header_text<'a>(headers: &'a HeaderMap, name: &str) -> &'a str {
    headers.get(name).and_then(|value| value.to_str().ok()).unwrap_or("")
}

fn refuse(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::routes::router;
    use axum::body::Body;
    use axum::http::Request;
    use notvid_core::Store;
    use std::sync::Arc;
    use tower::ServiceExt; // gives the router `.oneshot(request)`

    const HOST: &str = "127.0.0.1:4747";

    fn test_state(dir: &tempfile::TempDir) -> ServerState {
        let store = Arc::new(Store::open(dir.path()).unwrap());
        ServerState::new(store, 4747, false)
    }

    async fn send(state: &ServerState, request: Request<Body>) -> Response {
        router(state.clone()).oneshot(request).await.unwrap()
    }

    fn get(path: &str, host: &str) -> axum::http::request::Builder {
        Request::get(path).header(header::HOST, host)
    }

    #[tokio::test]
    async fn dns_rebinding_page_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        let request = get("/api/state", "evil.example:4747");
        assert_eq!(send(&state, request.body(Body::empty()).unwrap()).await.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn local_tabs_need_no_sign_in() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        for host in [HOST, "localhost:4747"] {
            let response = send(&state, get("/api/state", host).body(Body::empty()).unwrap()).await;
            assert_eq!(response.status(), StatusCode::OK, "{host}");
        }
    }

    #[tokio::test]
    async fn writes_from_other_sites_are_refused() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        let request = Request::post("/api/submit")
            .header(header::HOST, HOST)
            .header(header::ORIGIN, "https://evil.example")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from("{}"))
            .unwrap();
        assert_eq!(send(&state, request).await.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn old_sign_in_links_go_to_the_page() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        let response = send(&state, get("/auth?token=anything", HOST).body(Body::empty()).unwrap()).await;
        assert_eq!(response.status(), StatusCode::SEE_OTHER);
        assert_eq!(response.headers().get(header::LOCATION).unwrap(), "/");
    }

    async fn submit(state: &ServerState, body: serde_json::Value) -> StatusCode {
        let request = Request::post("/api/submit")
            .header(header::HOST, HOST)
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body.to_string()))
            .unwrap();
        send(state, request).await.status()
    }

    #[tokio::test]
    async fn trying_to_send_again_does_not_send_twice() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        assert_eq!(submit(&state, json!({ "message": "" })).await, StatusCode::OK);
        assert_eq!(submit(&state, json!({ "message": "", "afterRound": 0 })).await, StatusCode::OK);
        assert_eq!(state.store.read().unwrap().session.round, 1, "the first try had arrived");
        assert_eq!(submit(&state, json!({ "message": "", "afterRound": 1 })).await, StatusCode::OK);
        assert_eq!(state.store.read().unwrap().session.round, 2, "the first try had not arrived");
    }

    #[tokio::test]
    async fn sending_from_another_folders_page_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        assert_eq!(submit(&state, json!({ "dir": "/somewhere/else" })).await, StatusCode::BAD_REQUEST);
        assert_eq!(submit(&state, json!({ "dir": state.store.dir() })).await, StatusCode::OK);
        assert_eq!(state.store.read().unwrap().session.round, 1);
    }
}
