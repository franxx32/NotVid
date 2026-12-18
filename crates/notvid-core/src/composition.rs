//! HyperFrames compositions, reviewed live instead of as a rendered file.
//!
//! A HyperFrames project is a folder whose `index.html` has a root element with
//! `data-composition-id`. The review page plays it with the HyperFrames player, so
//! nothing has to be rendered first. In `notvid.json` it is an entry whose `file` is
//! that `index.html`, relative to the reviewed folder:
//! - `index.html` when the reviewed folder is the project itself,
//! - `promo/index.html` for a project in a folder directly inside it.
//!
//! A new version is any change to the project's files (HTML, CSS, scripts, assets),
//! the way a new render is a new version of a video.

use crate::folder::files::FileStamp;
use crate::store::NOTES_FILE;
use anyhow::{Context, Result};
use std::fs;
use std::path::{Path, PathBuf};

/// The entry page of every project.
pub const ENTRY_PAGE: &str = "index.html";

/// HyperFrames renders at the root's `data-fps`, else at this.
pub const DEFAULT_FPS: f64 = 30.0;

/// Folders in a project that aren't part of the film: renders, packages.
/// (Hidden folders such as `.hyperframes` and `.notvid` are skipped too.)
const NOT_THE_FILM: &[&str] = &["node_modules", "renders"];

/// Files whose bytes are read for the fingerprint. Other files (footage, music,
/// fonts) count by size and modified time, so big media isn't read on every change.
const SOURCE_EXTENSIONS: &[&str] =
    &["html", "htm", "css", "js", "mjs", "cjs", "ts", "json", "svg", "txt", "md", "vtt", "srt"];

/// The compositions in `dir`, as entry paths relative to it (`index.html`, `promo/index.html`), sorted.
///
/// When `dir` is a project itself, that's the only one: its subfolders are its own parts.
pub fn find_compositions(dir: &Path) -> Vec<String> {
    if is_composition_page(&dir.join(ENTRY_PAGE)) {
        return vec![ENTRY_PAGE.to_string()];
    }
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    let mut found: Vec<String> = entries
        .flatten()
        .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| !skipped_folder(name))
        .filter(|name| is_composition_page(&dir.join(name).join(ENTRY_PAGE)))
        .map(|name| format!("{name}/{ENTRY_PAGE}"))
        .collect();
    found.sort();
    found
}

/// Is `entry` (relative to the reviewed folder) the page of a composition?
pub fn is_entry(entry: &str) -> bool {
    entry == ENTRY_PAGE
        || entry
            .strip_suffix(&format!("/{ENTRY_PAGE}"))
            .is_some_and(|folder| !folder.is_empty() && !folder.contains(['/', '\\']))
}

/// The project folder of an entry: `dir` itself for `index.html`, `dir/promo` for `promo/index.html`.
pub fn project_dir(dir: &Path, entry: &str) -> PathBuf {
    dir.join(entry).parent().map(Path::to_path_buf).unwrap_or_else(|| dir.to_path_buf())
}

/// Does this HTML file hold a HyperFrames composition?
fn is_composition_page(page: &Path) -> bool {
    fs::read_to_string(page).is_ok_and(|html| html.contains("data-composition-id"))
}

fn skipped_folder(name: &str) -> bool {
    name.starts_with('.') || NOT_THE_FILM.contains(&name)
}

/// Every file of the film in `project`, relative to it, sorted. Skips hidden files and
/// folders, renders, packages, and `notvid.json` (our notes would count as a change).
fn film_files(project: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut folders = vec![PathBuf::new()];
    while let Some(relative) = folders.pop() {
        let Ok(entries) = fs::read_dir(project.join(&relative)) else { continue };
        for entry in entries.flatten() {
            let Ok(name) = entry.file_name().into_string() else { continue };
            let Ok(kind) = entry.file_type() else { continue };
            let path = relative.join(&name);
            if kind.is_dir() && !skipped_folder(&name) {
                folders.push(path);
            } else if kind.is_file()
                && !name.starts_with('.')
                && !(relative.as_os_str().is_empty() && name == NOTES_FILE)
            {
                files.push(path);
            }
        }
    }
    files.sort();
    files
}

/// Cheap to read, and changes whenever a file of the film does: the total size,
/// plus the file count, and the newest modified time.
pub fn stamp(project: &Path) -> Result<FileStamp> {
    let files = film_files(project);
    let mut size = files.len() as u64;
    let mut mtime = 0;
    for file in &files {
        let file_stamp = FileStamp::read(&project.join(file))?;
        size += file_stamp.size;
        mtime = mtime.max(file_stamp.mtime);
    }
    Ok(FileStamp { size, mtime })
}

/// `blake3:…` of the film's files: the names and bytes of the source files, and the
/// names, sizes and modified times of the rest.
pub fn fingerprint(project: &Path) -> Result<String> {
    let mut hasher = blake3::Hasher::new();
    for file in film_files(project) {
        let path = project.join(&file);
        hasher.update(file.to_string_lossy().as_bytes());
        hasher.update(&[0]);
        if is_source(&file) {
            let bytes = fs::read(&path).with_context(|| format!("can't read {}", path.display()))?;
            hasher.update(&(bytes.len() as u64).to_le_bytes());
            hasher.update(&bytes);
        } else {
            let file_stamp = FileStamp::read(&path)?;
            hasher.update(&file_stamp.size.to_le_bytes());
            hasher.update(&file_stamp.mtime.to_le_bytes());
        }
    }
    Ok(format!("blake3:{}", hasher.finalize().to_hex()))
}

fn is_source(file: &Path) -> bool {
    let extension = file.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    SOURCE_EXTENSIONS.contains(&extension.as_str())
}

/// What the root element says about the film.
#[derive(Debug, Clone, PartialEq)]
pub struct CompositionInfo {
    /// Seconds; 0 when the root doesn't say (the page reads it from the player).
    pub duration: f64,
    pub fps: f64,
    pub width: u32,
    pub height: u32,
}

/// Read `data-duration`, `data-fps`, `data-width` and `data-height` from the root
/// element of the composition page `page`.
pub fn read_info(page: &Path) -> Result<CompositionInfo> {
    let html = fs::read_to_string(page).with_context(|| format!("can't read {}", page.display()))?;
    Ok(info_from_html(&html))
}

fn info_from_html(html: &str) -> CompositionInfo {
    let tag = root_tag(html).unwrap_or("");
    let number = |name: &str| {
        attribute(tag, name).and_then(|value| value.trim().parse::<f64>().ok()).filter(|n| n.is_finite() && *n > 0.0)
    };
    CompositionInfo {
        duration: number("data-duration").unwrap_or(0.0),
        fps: number("data-fps").unwrap_or(DEFAULT_FPS),
        width: number("data-width").map(|n| n as u32).unwrap_or(1920),
        height: number("data-height").map(|n| n as u32).unwrap_or(1080),
    }
}

/// The opening tag of the root: a `data-root="true"` element, else the first with
/// `data-composition-id` (from `<` to `>`).
fn root_tag(html: &str) -> Option<&str> {
    let tags_with_id = html.match_indices("data-composition-id").filter_map(|(at, _)| enclosing_tag(html, at));
    let mut first = None;
    for tag in tags_with_id {
        if attribute(tag, "data-root") == Some("true") {
            return Some(tag);
        }
        first.get_or_insert(tag);
    }
    first
}

/// The tag around byte `at`: from the `<` before it to the `>` after it.
fn enclosing_tag(html: &str, at: usize) -> Option<&str> {
    let start = html[..at].rfind('<')?;
    if html[start..at].contains('>') {
        return None; // `at` is in text, not inside a tag
    }
    let end = at + html[at..].find('>')?;
    Some(&html[start..=end])
}

/// The value of `name="…"` (or `'…'`) in an opening tag.
fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let mut from = 0;
    while let Some(found) = tag[from..].find(name) {
        let at = from + found;
        from = at + name.len();
        let before = tag[..at].chars().next_back();
        if !before.is_some_and(char::is_whitespace) {
            continue; // part of a longer name, like `xdata-fps`
        }
        let rest = tag[from..].trim_start();
        let Some(rest) = rest.strip_prefix('=') else { continue };
        let rest = rest.trim_start();
        let quote = rest.chars().next()?;
        if quote == '"' || quote == '\'' {
            let value = &rest[1..];
            return value.find(quote).map(|end| &value[..end]);
        }
        return rest.split(|c: char| c.is_whitespace() || c == '>').next();
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"<!doctype html><html data-composition-variables='[{"id":"a"}]'><body>
      <div id="root" data-composition-id="main" data-start="0" data-duration="12.5" data-fps="60"
           data-width="1080" data-height="1920">
        <div id="intro" data-composition-id="intro" data-composition-src="compositions/intro.html" data-duration="4"></div>
      </div></body></html>"#;

    #[test]
    fn reads_the_root_element() {
        let info = info_from_html(PAGE);
        assert_eq!(info, CompositionInfo { duration: 12.5, fps: 60.0, width: 1080, height: 1920 });
    }

    #[test]
    fn a_marked_root_wins_and_missing_values_have_defaults() {
        let html = r#"<div data-composition-id="x" data-duration="3"></div><div data-root="true" data-composition-id="main"></div>"#;
        let info = info_from_html(html);
        assert_eq!(info, CompositionInfo { duration: 0.0, fps: 30.0, width: 1920, height: 1080 });
    }

    #[test]
    fn tells_entries_apart() {
        assert!(is_entry("index.html"));
        assert!(is_entry("promo/index.html"));
        assert!(!is_entry("a/b/index.html"));
        assert!(!is_entry("/index.html"));
        assert!(!is_entry("intro.mp4"));
    }

    #[test]
    fn finds_projects_and_fingerprints_their_files() {
        let dir = tempfile::tempdir().unwrap();
        let project = dir.path().join("promo");
        fs::create_dir_all(project.join("compositions")).unwrap();
        fs::create_dir_all(project.join(".hyperframes")).unwrap();
        fs::write(project.join(ENTRY_PAGE), PAGE).unwrap();
        fs::write(project.join("compositions/intro.html"), "<template></template>").unwrap();
        fs::create_dir_all(dir.path().join("other")).unwrap();
        fs::write(dir.path().join("other/index.html"), "<p>not a film</p>").unwrap();
        assert_eq!(find_compositions(dir.path()), vec!["promo/index.html"]);

        let before = fingerprint(&project).unwrap();
        // Hidden folders (HyperFrames' own state) don't count as a change.
        fs::write(project.join(".hyperframes/state.json"), "{}").unwrap();
        assert_eq!(fingerprint(&project).unwrap(), before);
        fs::write(project.join("compositions/intro.html"), "<template><p>hi</p></template>").unwrap();
        assert_ne!(fingerprint(&project).unwrap(), before);
    }

    #[test]
    fn the_reviewed_folder_can_be_the_project() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(ENTRY_PAGE), PAGE).unwrap();
        assert_eq!(find_compositions(dir.path()), vec!["index.html"]);
        let before = fingerprint(dir.path()).unwrap();
        // Our notes file sits in the project here; writing it isn't a new version.
        fs::write(dir.path().join(NOTES_FILE), "{}").unwrap();
        assert_eq!(fingerprint(dir.path()).unwrap(), before);
    }
}
