//! Who may talk to the server.
//!
//! Any web page you visit can send requests to 127.0.0.1, so listening only
//! there isn't enough. Every request passes [`guard`] first:
//!
//! 1. **Host check:** only requests addressed to `127.0.0.1`, `localhost` or
//!    `[::1]` on our port. A DNS-rebinding page arrives with its own host name.
//! 2. **Origin check:** a request sent by another site is refused.
//! 3. **Token check:** notes, video and snapshots need the secret token, either
//!    in the cookie set by the sign-in link (`/auth?token=…`, which the CLI
//!    prints) or in an `x-notvid-token` header (sent by the CLI itself).

use super::state::ServerState;
use anyhow::{Result, anyhow};
use axum::Json;
use axum::extract::{Query, Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;
use std::path::Path;

/// Header the CLI uses to send the token.
pub const TOKEN_HEADER: &str = "x-notvid-token";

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

    if needs_token(request.uri().path()) && !has_token(&state, request.headers()) {
        return refuse(StatusCode::UNAUTHORIZED, "not signed in: open the link notvid printed in your terminal");
    }

    next.run(request).await
}

#[derive(Deserialize)]
pub struct SignInQuery {
    token: String,
}

/// `GET /auth?token=…`: the link the CLI prints. Sets the cookie, then shows the review page.
pub async fn sign_in(State(state): State<ServerState>, Query(query): Query<SignInQuery>) -> Response {
    if query.token != *state.token {
        let message = "This NotVid link is out of date. Use the link notvid printed in your terminal.";
        return (StatusCode::UNAUTHORIZED, message).into_response();
    }
    // HttpOnly: page scripts can't read it. SameSite=Strict: other sites' requests don't carry it.
    let cookie = format!("{}={}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000", state.cookie_name, state.token);
    let headers = [(header::LOCATION, "/".to_string()), (header::SET_COOKIE, cookie)];
    (StatusCode::SEE_OTHER, headers).into_response()
}

pub fn sign_in_url(port: u16, token: &str) -> String {
    format!("http://127.0.0.1:{port}/auth?token={token}")
}

/// 24 random bytes as 48 hex characters.
pub fn new_token() -> Result<String> {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).map_err(|e| anyhow!("no random source: {e}"))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Reject tokens from old or edited server files that are too short to be safe.
pub fn is_strong_token(token: &str) -> bool {
    token.len() >= 32
}

/// One cookie name per folder: browsers don't keep cookies apart by port,
/// so two folders open at once would otherwise overwrite each other's cookie.
pub fn cookie_name(dir: &Path) -> String {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut hasher = DefaultHasher::new();
    dir.hash(&mut hasher);
    format!("notvid_{:08x}", hasher.finish() as u32)
}

fn allowed_hosts(port: u16) -> [String; 3] {
    [format!("127.0.0.1:{port}"), format!("localhost:{port}"), format!("[::1]:{port}")]
}

/// Everything private needs the token. The page itself (HTML, scripts, icons)
/// doesn't, so a tab without the cookie can still show "Open NotVid from your terminal".
/// `/api/ping` stays open so the CLI can find a running server.
fn needs_token(path: &str) -> bool {
    let is_api = path.starts_with("/api/") && path != "/api/ping";
    is_api || path.starts_with("/media/") || path.starts_with("/snapshots/")
}

fn has_token(state: &ServerState, headers: &HeaderMap) -> bool {
    let token = state.token.as_str();
    if header_text(headers, TOKEN_HEADER) == token {
        return true;
    }
    cookies(headers).any(|(name, value)| name == state.cookie_name.as_str() && value == token)
}

/// Every `name=value` pair in the request's `Cookie` headers.
fn cookies(headers: &HeaderMap) -> impl Iterator<Item = (&str, &str)> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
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
        ServerState::new(store, 4747, "t".repeat(48), false)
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
        let request = get("/api/state", "evil.example:4747").header(TOKEN_HEADER, state.token.as_str());
        assert_eq!(send(&state, request.body(Body::empty()).unwrap()).await.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn private_paths_need_the_token() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        for path in ["/api/state", "/media/a.mp4", "/snapshots/n1.png"] {
            let response = send(&state, get(path, HOST).body(Body::empty()).unwrap()).await;
            assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{path}");
        }
        let ping = send(&state, get("/api/ping", HOST).body(Body::empty()).unwrap()).await;
        assert_eq!(ping.status(), StatusCode::OK, "the CLI's ping stays open");
    }

    #[tokio::test]
    async fn cookie_or_header_lets_you_in() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        let cookie = format!("{}={}", state.cookie_name, state.token);
        let with_cookie = get("/api/state", HOST).header(header::COOKIE, cookie);
        assert_eq!(send(&state, with_cookie.body(Body::empty()).unwrap()).await.status(), StatusCode::OK);
        let with_header = get("/api/state", "localhost:4747").header(TOKEN_HEADER, state.token.as_str());
        assert_eq!(send(&state, with_header.body(Body::empty()).unwrap()).await.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn writes_from_other_sites_are_refused_even_with_the_cookie() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        let request = Request::post("/api/submit")
            .header(header::HOST, HOST)
            .header(header::ORIGIN, "https://evil.example")
            .header(header::COOKIE, format!("{}={}", state.cookie_name, state.token))
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from("{}"))
            .unwrap();
        assert_eq!(send(&state, request).await.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn sign_in_link_sets_the_cookie() {
        let dir = tempfile::tempdir().unwrap();
        let state = test_state(&dir);
        let good = send(&state, get(&format!("/auth?token={}", state.token), HOST).body(Body::empty()).unwrap()).await;
        assert_eq!(good.status(), StatusCode::SEE_OTHER);
        let cookie = good.headers().get(header::SET_COOKIE).unwrap().to_str().unwrap();
        assert!(cookie.contains("HttpOnly"));

        let bad = send(&state, get("/auth?token=nope", HOST).body(Body::empty()).unwrap()).await;
        assert_eq!(bad.status(), StatusCode::UNAUTHORIZED);
    }
}
