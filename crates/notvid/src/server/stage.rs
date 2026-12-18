//! The stage: a second local server, on its own port, that serves live compositions
//! (HyperFrames projects and Remotion builds) to the player on the review page.
//!
//! A composition is a web page with its own scripts. On the review page's address those
//! scripts could use NotVid's API, so they run from this other address instead: a
//! different port is a different origin, the browser keeps the two apart, and the
//! review page talks to the player only through messages.
//!
//! What it serves:
//! - files inside a composition's project folder, never `notvid.json` or hidden files;
//! - the composition's `index.html` with the HyperFrames runtime script added, which a
//!   player needs in a composition from another origin;
//! - the runtime itself, bundled with the review page, at [`RUNTIME_PATH`];
//! - Remotion builds, from `.notvid/remotion/`, at [`REMOTION_PATH`] (a build's
//!   `public` folder is a link to the project's own).
//!
//! Who may use it: the same Host check as the review server, no requests from other
//! sites, and only the review page may show its pages in a frame.

use super::files;
use anyhow::Result;
use axum::Router;
use axum::body::Body;
use axum::extract::{Path as UrlPath, Request, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use notvid_core::Store;
use notvid_core::composition::{ENTRY_PAGE, find_compositions};
use notvid_core::remotion;
use notvid_core::store::{DATA_DIR, NOTES_FILE};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::net::TcpListener;
use tower::ServiceExt;
use tower_http::services::ServeFile;

/// Where a composition page loads the HyperFrames runtime from.
pub const RUNTIME_PATH: &str = "__notvid/hyperframe.runtime.iife.js";
/// Where Remotion builds are served: `__notvid/remotion/<project>/<build>/index.html`.
pub const REMOTION_PATH: &str = "__notvid/remotion/";
/// The runtime inside the built review page (`ui/vite.config.ts` puts it there).
const RUNTIME_ASSET: &str = "hyperframes/hyperframe.runtime.iife.js";

#[derive(Clone)]
struct Stage {
    store: Arc<Store>,
    /// This server's port.
    port: u16,
    /// The review page's port: the only page allowed to frame ours.
    page_port: u16,
}

/// Start the stage on a free port; returns the port.
pub async fn start(store: Arc<Store>, page_port: u16) -> Result<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let port = listener.local_addr()?.port();
    let app = router(Stage { store, port, page_port });
    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    Ok(port)
}

/// The stage's address, which the review page puts in front of a composition's entry.
pub fn url(port: u16) -> String {
    format!("http://127.0.0.1:{port}")
}

fn router(stage: Stage) -> Router {
    Router::new()
        .route("/{*path}", get(serve))
        .layer(middleware::from_fn_with_state(stage.clone(), guard))
        .with_state(stage)
}

/// Host check, no requests from other sites, and only the review page may frame us.
async fn guard(State(stage): State<Stage>, request: Request, next: Next) -> Response {
    let ours = hosts(stage.port);
    let headers = request.headers();
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or("");
    if !ours.iter().any(|allowed| allowed == host) {
        return refuse("NotVid only answers to 127.0.0.1");
    }
    // A request from another website. (The review page is the same site: same host, other port.)
    if headers.get("sec-fetch-site").is_some_and(|site| site == "cross-site") {
        return refuse("requests from other sites are not allowed");
    }
    if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok())
        && !ours.iter().any(|allowed| origin == format!("http://{allowed}"))
    {
        return refuse("requests from other sites are not allowed");
    }

    let mut response = next.run(request).await;
    // (CSP takes no IPv6 addresses; the review page is never on [::1] anyway, as both servers listen on 127.0.0.1.)
    let page = format!("http://127.0.0.1:{0} http://localhost:{0}", stage.page_port);
    let headers = response.headers_mut();
    if let Ok(value) = HeaderValue::from_str(&format!("frame-ancestors {page}")) {
        headers.insert(header::CONTENT_SECURITY_POLICY, value);
    }
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    // An edited file must show on the next load.
    headers.entry(header::CACHE_CONTROL).or_insert(HeaderValue::from_static("no-cache"));
    response
}

fn hosts(port: u16) -> [String; 3] {
    [format!("127.0.0.1:{port}"), format!("localhost:{port}"), format!("[::1]:{port}")]
}

fn refuse(message: &'static str) -> Response {
    (StatusCode::FORBIDDEN, message).into_response()
}

/// `GET /{path}`: the runtime, a composition page, or a file of a composition's project.
async fn serve(State(stage): State<Stage>, UrlPath(path): UrlPath<String>, request: Request) -> Response {
    if path == RUNTIME_PATH {
        return match files::embedded(RUNTIME_ASSET) {
            Some(script) => ([(header::CONTENT_TYPE, "text/javascript")], script).into_response(),
            None => (StatusCode::NOT_FOUND, "The review UI isn't built. Run `npm run build` in ui/.").into_response(),
        };
    }
    if let Some(rest) = path.strip_prefix(REMOTION_PATH) {
        let Some(file) = build_file(&stage.store, rest) else {
            return StatusCode::NOT_FOUND.into_response();
        };
        let page = rest.ends_with("/index.html");
        return match ServeFile::new(&file).oneshot(request).await {
            Ok(response) => {
                let mut response = response.map(Body::new).into_response();
                if page {
                    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
                }
                response
            }
            Err(never) => match never {},
        };
    }
    let Some(file) = film_file(&stage.store, &path) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    if file.is_page {
        return match fs::read_to_string(&file.path) {
            Ok(html) => (
                [(header::CONTENT_TYPE, "text/html; charset=utf-8"), (header::CACHE_CONTROL, "no-store")],
                with_runtime(&html),
            )
                .into_response(),
            Err(_) => StatusCode::NOT_FOUND.into_response(),
        };
    }
    match ServeFile::new(&file.path).oneshot(request).await {
        Ok(response) => response.map(Body::new).into_response(),
        Err(never) => match never {},
    }
}

struct FilmFile {
    path: PathBuf,
    /// The composition's `index.html`, which gets the runtime added.
    is_page: bool,
}

/// The file at `path` (relative to the reviewed folder), if it belongs to a composition's
/// project: no `..`, no hidden files or folders, not our notes.
fn film_file(store: &Store, path: &str) -> Option<FilmFile> {
    let parts: Vec<&str> = path.split('/').collect();
    let safe = parts
        .iter()
        .all(|part| !part.is_empty() && !part.starts_with('.') && !part.contains('\\') && !part.contains(':'));
    if !safe || path == NOTES_FILE {
        return None;
    }
    let dir = store.dir();
    let projects = find_compositions(dir);
    let in_project = projects.iter().any(|entry| match entry.strip_suffix(ENTRY_PAGE) {
        Some("") => true, // the reviewed folder is the project
        Some(folder) => path.starts_with(folder),
        None => false,
    });
    if !in_project {
        return None;
    }
    let full = dir.join(path);
    if !full.is_file() {
        return None;
    }
    Some(FilmFile { path: full, is_page: projects.iter().any(|entry| entry == path) })
}

/// A file of a Remotion build: `<project>/<build>/<file>`, inside `.notvid/remotion/`.
/// No `..` or hidden parts; the build must be one of a Remotion project's.
fn build_file(store: &Store, rest: &str) -> Option<PathBuf> {
    let parts: Vec<&str> = rest.split('/').collect();
    let safe = parts
        .iter()
        .all(|part| !part.is_empty() && *part != ".." && !part.starts_with('.') && !part.contains(['\\', ':']));
    if !safe || parts.len() < 3 {
        return None;
    }
    let (slug, build) = (parts[0], parts[1]);
    let dir = store.dir();
    let known = remotion::find_projects(dir).iter().any(|project| remotion::slug(project) == slug);
    let builds = dir.join(DATA_DIR).join(remotion::BUILDS_DIR);
    let full = builds.join(slug).join(build).join(parts[2..].join("/"));
    (known && build.chars().all(|c| c.is_ascii_hexdigit()) && full.is_file()).then_some(full)
}

/// The page with the runtime script added at the start of `<head>`, before the page's own scripts.
fn with_runtime(html: &str) -> String {
    let script = format!("<script src=\"/{RUNTIME_PATH}\"></script>");
    let lower = html.to_ascii_lowercase();
    let after_tag = |name: &str| {
        lower
            .find(&format!("<{name}"))
            .filter(|&at| lower[at + name.len() + 1..].starts_with(['>', ' ', '\n', '\t', '\r']))
            .and_then(|at| lower[at..].find('>').map(|end| at + end + 1))
    };
    match after_tag("head").or_else(|| after_tag("html")) {
        Some(at) => format!("{}{script}{}", &html[..at], &html[at..]),
        None => format!("{script}{html}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::Request;

    const PAGE: &str = r#"<!doctype html><html><head><title>x</title></head><body><div data-composition-id="main"></div></body></html>"#;

    fn stage_for(dir: &tempfile::TempDir) -> Stage {
        Stage { store: Arc::new(Store::open(dir.path()).unwrap()), port: 5000, page_port: 4747 }
    }

    async fn get(stage: &Stage, path: &str, headers: &[(&str, &str)]) -> Response {
        let mut request = Request::get(path).header(header::HOST, "127.0.0.1:5000");
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        router(stage.clone()).oneshot(request.body(Body::empty()).unwrap()).await.unwrap()
    }

    fn project(dir: &tempfile::TempDir) {
        let promo = dir.path().join("promo");
        fs::create_dir_all(promo.join("assets")).unwrap();
        fs::write(promo.join("index.html"), PAGE).unwrap();
        fs::write(promo.join("assets/logo.png"), b"png").unwrap();
        fs::write(dir.path().join("secret.txt"), "not part of a film").unwrap();
        fs::write(dir.path().join(NOTES_FILE), "{}").unwrap();
    }

    #[test]
    fn adds_the_runtime_before_the_pages_scripts() {
        let out = with_runtime(PAGE);
        assert!(out.starts_with(
            r#"<!doctype html><html><head><script src="/__notvid/hyperframe.runtime.iife.js"></script><title>"#
        ));
        assert!(with_runtime("<div data-composition-id=\"x\"></div>").starts_with("<script"));
        // `<header>` isn't `<head>`.
        assert!(with_runtime("<html><header></header></html>").starts_with("<html><script"));
    }

    #[tokio::test]
    async fn serves_only_the_film() {
        let dir = tempfile::tempdir().unwrap();
        project(&dir);
        let stage = stage_for(&dir);
        assert_eq!(get(&stage, "/promo/assets/logo.png", &[]).await.status(), StatusCode::OK);
        let page = get(&stage, "/promo/index.html", &[]).await;
        assert_eq!(page.status(), StatusCode::OK);
        let csp = page.headers().get(header::CONTENT_SECURITY_POLICY).unwrap().to_str().unwrap().to_string();
        assert!(csp.contains("frame-ancestors http://127.0.0.1:4747"), "{csp}");
        for outside in ["/secret.txt", "/notvid.json", "/promo/../secret.txt", "/.notvid/lock"] {
            assert_eq!(get(&stage, outside, &[]).await.status(), StatusCode::NOT_FOUND, "{outside}");
        }
    }

    #[tokio::test]
    async fn serves_remotion_builds_and_nothing_else_in_notvid_folder() {
        let dir = tempfile::tempdir().unwrap();
        let reel = dir.path().join("reel");
        fs::create_dir_all(&reel).unwrap();
        fs::write(reel.join("package.json"), r#"{"dependencies":{"remotion":"4.0.540"}}"#).unwrap();
        let build = dir.path().join(".notvid/remotion/reel/0123456789abcdef");
        fs::create_dir_all(&build).unwrap();
        fs::write(build.join("index.html"), "<!doctype html>").unwrap();
        fs::write(build.join("bundle.js"), "//").unwrap();
        fs::write(dir.path().join(".notvid/remotion/reel/latest.json"), "{}").unwrap();
        let stage = stage_for(&dir);

        let page = get(&stage, "/__notvid/remotion/reel/0123456789abcdef/index.html", &[]).await;
        assert_eq!(page.status(), StatusCode::OK);
        assert_eq!(page.headers().get(header::CACHE_CONTROL).unwrap(), "no-store");
        assert_eq!(
            get(&stage, "/__notvid/remotion/reel/0123456789abcdef/bundle.js", &[]).await.status(),
            StatusCode::OK
        );
        for outside in [
            "/__notvid/remotion/reel/latest.json",
            "/__notvid/remotion/other/0123456789abcdef/index.html",
            "/__notvid/remotion/reel/0123456789abcdef/../latest.json",
            "/__notvid/remotion/reel/not-a-build/index.html",
        ] {
            assert_eq!(get(&stage, outside, &[]).await.status(), StatusCode::NOT_FOUND, "{outside}");
        }
    }

    #[tokio::test]
    async fn other_sites_are_refused() {
        let dir = tempfile::tempdir().unwrap();
        project(&dir);
        let stage = stage_for(&dir);
        let from_elsewhere = get(&stage, "/promo/index.html", &[("origin", "https://evil.example")]).await;
        assert_eq!(from_elsewhere.status(), StatusCode::FORBIDDEN);
        let cross_site = get(&stage, "/promo/index.html", &[("sec-fetch-site", "cross-site")]).await;
        assert_eq!(cross_site.status(), StatusCode::FORBIDDEN);
        let rebinding = router(stage.clone())
            .oneshot(
                Request::get("/promo/index.html")
                    .header(header::HOST, "evil.example:5000")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(rebinding.status(), StatusCode::FORBIDDEN);
    }
}
