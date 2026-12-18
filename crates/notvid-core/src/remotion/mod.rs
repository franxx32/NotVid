//! Remotion projects, reviewed live instead of as a rendered file.
//!
//! A Remotion project is a folder whose `package.json` depends on `remotion`. Its
//! compositions are React code, so NotVid builds the project (`remotion bundle`, about a
//! second with rspack) and the review page plays the build with `@remotion/player`.
//! Each composition is one entry in `notvid.json`, named by its id:
//! - `Reel` when the reviewed folder is the project itself,
//! - `promo/Reel` for a project in a folder directly inside it.
//!
//! How a build plays in the browser: Remotion's build has one page. Its render mode
//! is what `remotion still` and `remotion render` drive; in a normal browser it loads
//! the Studio UI. NotVid's config (`config.js`) swaps that Studio module for
//! `player.mjs`, so the same build is NotVid's player and Remotion's render page.
//!
//! A new version is any change to a file the build read (the code, imported JSON and
//! images, even outside the project folder), to `public/`, `package.json` or the config.
//! Builds live in `.notvid/remotion/<project>/<hash>/`, the newest few kept.

use crate::folder::files::FileStamp;
use crate::store::DATA_DIR;
use crate::tools::{find_node_tool, run};
use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::Duration;

/// Where builds go, inside `.notvid/`.
pub const BUILDS_DIR: &str = "remotion";

const BUILD_TIMEOUT: Duration = Duration::from_secs(300);
const COMPOSITIONS_TIMEOUT: Duration = Duration::from_secs(180);
const STILL_TIMEOUT: Duration = Duration::from_secs(200);

/// Builds kept per project: the newest, and a couple the page may still be showing.
const KEEP_BUILDS: usize = 3;

/// Files whose bytes are read for the fingerprint. Others (footage, music, fonts)
/// count by size and modified time.
const SOURCE_EXTENSIONS: &[&str] =
    &["ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "css", "html", "md", "txt", "svg", "vtt", "srt", "yaml", "yml"];

const CONFIG_FILES: &[&str] = &["remotion.config.ts", "remotion.config.js", "remotion.config.mjs"];

const CONFIG_JS: &str = include_str!("config.js");
const PLAYER_MJS: &str = include_str!("player.mjs");
const COMPOSITIONS_CJS: &str = include_str!("compositions.cjs");

/// What Remotion reports about one composition.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompositionFacts {
    pub id: String,
    pub duration_in_frames: u64,
    pub fps: f64,
    pub width: u32,
    pub height: u32,
}

impl CompositionFacts {
    pub fn duration(&self) -> f64 {
        if self.fps > 0.0 { self.duration_in_frames as f64 / self.fps } else { 0.0 }
    }
}

/// The newest build of a project (`.notvid/remotion/<project>/latest.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Build {
    /// `blake3:…` of everything the build depends on: the version.
    pub hash: String,
    /// Stamp of those files when it was built (see [`FileStamp`]).
    pub size: u64,
    pub mtime: i64,
    /// The files the bundler read, outside `node_modules`.
    pub files_read: Vec<PathBuf>,
    /// Its folder in `.notvid/remotion/<project>/`.
    pub folder: String,
    pub compositions: Vec<CompositionFacts>,
}

impl Build {
    pub fn stamp(&self) -> FileStamp {
        FileStamp { size: self.size, mtime: self.mtime }
    }
}

/// The Remotion projects in `dir`, relative to it: `""` when `dir` is one itself (its
/// subfolders are then its own parts), else the folders directly inside it that are, sorted.
pub fn find_projects(dir: &Path) -> Vec<String> {
    if is_project(dir) {
        return vec![String::new()];
    }
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    let mut found: Vec<String> = entries
        .flatten()
        .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| !name.starts_with('.') && name != "node_modules")
        .filter(|name| is_project(&dir.join(name)))
        .collect();
    found.sort();
    found
}

/// Does `folder` hold a Remotion project? (Its `package.json` depends on `remotion`.)
pub fn is_project(folder: &Path) -> bool {
    let Ok(text) = fs::read_to_string(folder.join("package.json")) else { return false };
    let Ok(package) = serde_json::from_str::<serde_json::Value>(&text) else { return false };
    ["dependencies", "devDependencies"].iter().any(|field| package[field].get("remotion").is_some())
}

/// The entry of composition `id` in `project`: `Reel`, or `promo/Reel`.
pub fn entry(project: &str, id: &str) -> String {
    if project.is_empty() { id.to_string() } else { format!("{project}/{id}") }
}

/// `promo/Reel` → (`promo`, `Reel`); `Reel` → (``, `Reel`).
pub fn split_entry(entry: &str) -> (&str, &str) {
    entry.rsplit_once('/').unwrap_or(("", entry))
}

/// Could `entry` name a composition? Remotion ids are letters, digits, `-` and CJK,
/// so they never have a dot (that tells them from files such as `index.html`).
pub fn is_entry(entry: &str) -> bool {
    let (project, id) = split_entry(entry);
    !id.is_empty() && !id.contains(['.', '\\', ':']) && !project.contains(['/', '\\']) && !project.starts_with('.')
}

/// The newest build of `project`, if it has one.
pub fn latest(dir: &Path, project: &str) -> Option<Build> {
    let text = fs::read_to_string(builds_dir(dir, project).join("latest.json")).ok()?;
    let build: Build = serde_json::from_str(&text).ok()?;
    builds_dir(dir, project).join(&build.folder).is_dir().then_some(build)
}

/// The folder of a build, inside `.notvid/remotion/`.
pub fn build_folder(dir: &Path, project: &str, build: &Build) -> PathBuf {
    builds_dir(dir, project).join(&build.folder)
}

/// Where the stage serves a build: `<slug>/<folder>`, relative to `.notvid/remotion/`.
pub fn build_path(project: &str, build: &Build) -> String {
    format!("{}/{}", slug(project), build.folder)
}

/// The last build error of each project, if its last build failed.
pub fn build_errors(dir: &Path) -> Vec<(String, String)> {
    find_projects(dir)
        .into_iter()
        .filter_map(|project| {
            let message = fs::read_to_string(builds_dir(dir, &project).join("error.txt")).ok()?;
            Some((project, message))
        })
        .collect()
}

/// The current build of `project`: the newest one if nothing it depends on changed,
/// else a new build. Building takes a few seconds; call it outside the notes lock.
pub fn ensure(dir: &Path, project: &str) -> Result<Build> {
    let builds = builds_dir(dir, project);
    fs::create_dir_all(&builds)?;
    let lock_file = fs::OpenOptions::new().create(true).truncate(false).write(true).open(builds.join("lock"))?;
    let mut lock = fd_lock::RwLock::new(lock_file);
    let _held = lock.write()?; // one build of a project at a time, across processes

    let error_file = builds.join("error.txt");
    let project_dir = dir.join(project);
    if let Some(mut build) = latest(dir, project) {
        let files = inputs(&project_dir, &build.files_read);
        let stamp = stamp(&files);
        if stamp == build.stamp() {
            let _ = fs::remove_file(&error_file);
            return Ok(build);
        }
        if fingerprint(&project_dir, &files)? == build.hash {
            // Touched but identical: remember the new stamp so we don't hash again.
            build.size = stamp.size;
            build.mtime = stamp.mtime;
            save_latest(&builds, &build)?;
            let _ = fs::remove_file(&error_file);
            return Ok(build);
        }
    }
    match build_now(dir, project, &builds) {
        Ok(build) => {
            let _ = fs::remove_file(&error_file);
            Ok(build)
        }
        Err(error) => {
            let _ = fs::write(&error_file, format!("{error:#}"));
            Err(error)
        }
    }
}

/// Draw frame `frame` of the composition `entry` as a PNG with `remotion still`.
pub fn still(dir: &Path, entry: &str, frame: u64, out: &Path) -> Result<Vec<u8>> {
    let (project, id) = split_entry(entry);
    let build = latest(dir, project).context("this composition hasn't been built")?;
    let project_dir = dir.join(project);
    let _ = fs::remove_file(out);
    let mut command = remotion_cli(&project_dir)?;
    command
        .arg("still")
        .arg(build_folder(dir, project, &build))
        .arg(id)
        .arg(out)
        .arg(format!("--frame={frame}"))
        .args(["--image-format=png", "--log=error"])
        .current_dir(&project_dir);
    run(command, STILL_TIMEOUT, "Remotion couldn't draw the frame")?;
    fs::read(out).context("Remotion saved no frame")
}

fn build_now(dir: &Path, project: &str, builds: &Path) -> Result<Build> {
    let building = builds.join(format!("building-{}", std::process::id()));
    if building.exists() {
        fs::remove_dir_all(&building)?;
    }
    let result = build_into(dir, project, builds, &building);
    if building.exists() {
        let _ = fs::remove_dir_all(&building); // a failed build, or one we had already
    }
    result
}

fn build_into(dir: &Path, project: &str, builds: &Path, building: &Path) -> Result<Build> {
    let project_dir = dir.join(project);
    let name = if project.is_empty() { "the project".to_string() } else { project.to_string() };
    let generated = write_generated_files(&project_dir)?;
    let empty_public = dir.join(DATA_DIR).join(BUILDS_DIR).join("empty-public");
    fs::create_dir_all(&empty_public)?;
    let files_read_list = builds.join("files-read.json");
    let _ = fs::remove_file(&files_read_list);

    let mut command = remotion_cli(&project_dir)?;
    command
        .arg("bundle")
        .arg(format!("--config={}", generated.join("remotion.config.js").display()))
        .arg(format!("--out-dir={}", building.display()))
        .arg(format!("--public-dir={}", empty_public.display()))
        .arg("--log=error")
        .env("NOTVID_FILES_READ", &files_read_list)
        .current_dir(&project_dir);
    run(command, BUILD_TIMEOUT, &format!("Remotion couldn't build {name}"))?;

    let files_read = read_files_list(&files_read_list, dir);
    let files = inputs(&project_dir, &files_read);
    let hash = fingerprint(&project_dir, &files)?;
    let stamp = stamp(&files);
    link_public(&project_dir, building)?;

    let node = find_node_tool("node").context("can't find Node.js")?;
    let mut command = Command::new(node);
    command.arg(generated.join("compositions.cjs")).arg(building).current_dir(&project_dir);
    let printed = run(command, COMPOSITIONS_TIMEOUT, &format!("Remotion couldn't list the compositions of {name}"))?;
    let compositions: Vec<CompositionFacts> =
        serde_json::from_str(printed.trim()).context("Remotion's list of compositions didn't make sense")?;

    let folder = hash.trim_start_matches("blake3:").chars().take(16).collect::<String>();
    let target = builds.join(&folder);
    if !target.exists() {
        fs::rename(building, &target)?;
    } // else: built before, from the same files; `build_now` removes this one
    let build = Build { hash, size: stamp.size, mtime: stamp.mtime, files_read, folder, compositions };
    save_latest(builds, &build)?;
    prune(builds, &build.folder);
    Ok(build)
}

/// `node <project>/node_modules/@remotion/cli/<bin>`: the project's own Remotion.
fn remotion_cli(project_dir: &Path) -> Result<Command> {
    let cli = project_dir.join("node_modules/@remotion/cli");
    let package = fs::read_to_string(cli.join("package.json"))
        .with_context(|| format!("Remotion isn't installed in {}: run `npm install` there", project_dir.display()))?;
    let package: serde_json::Value = serde_json::from_str(&package)?;
    let bin = match &package["bin"] {
        serde_json::Value::String(path) => path.clone(),
        other => other["remotion"].as_str().unwrap_or("remotion-cli.js").to_string(),
    };
    let node = find_node_tool("node").context("can't find Node.js: install it to review Remotion projects")?;
    let mut command = Command::new(node);
    command.arg(cli.join(bin));
    Ok(command)
}

/// NotVid's files for the build, in the project's `node_modules/.cache/notvid/` (so the
/// player's imports find the project's own `react`, `remotion` and `@remotion/player`).
fn write_generated_files(project_dir: &Path) -> Result<PathBuf> {
    if !project_dir.join("node_modules").is_dir() {
        bail!("Remotion isn't installed in {}: run `npm install` there", project_dir.display());
    }
    let generated = project_dir.join("node_modules/.cache/notvid");
    fs::create_dir_all(&generated)?;
    let player = generated.join("player.mjs");
    let user_config = CONFIG_FILES.iter().map(|name| project_dir.join(name)).find(|path| path.is_file());
    let import_user_config = match user_config {
        Some(path) => format!("import {};", serde_json::to_string(&path.to_string_lossy())?),
        None => "// (The project has no remotion.config.)".to_string(),
    };
    let config = CONFIG_JS
        .replace("__USER_CONFIG__", &import_user_config)
        .replace("__PLAYER__", &serde_json::to_string(&player.to_string_lossy())?);
    write_if_changed(&generated.join("remotion.config.js"), &config)?;
    write_if_changed(&player, PLAYER_MJS)?;
    write_if_changed(&generated.join("compositions.cjs"), COMPOSITIONS_CJS)?;
    Ok(generated)
}

fn write_if_changed(path: &Path, text: &str) -> Result<()> {
    if fs::read_to_string(path).ok().as_deref() != Some(text) {
        fs::write(path, text)?;
    }
    Ok(())
}

/// The files the bundler said it read, minus packages and NotVid's own folder.
fn read_files_list(list: &Path, dir: &Path) -> Vec<PathBuf> {
    let Ok(text) = fs::read_to_string(list) else { return Vec::new() };
    let Ok(paths) = serde_json::from_str::<Vec<PathBuf>>(&text) else { return Vec::new() };
    let ours = dir.join(DATA_DIR);
    let mut files: Vec<PathBuf> = paths
        .into_iter()
        .filter(|path| path.is_absolute() && path.is_file())
        .filter(|path| !path.components().any(|part| part == Component::Normal("node_modules".as_ref())))
        .filter(|path| !path.starts_with(&ours))
        .collect();
    files.sort();
    files.dedup();
    files
}

/// Everything a build depends on: the files it read, `public/`, `package.json`, the config.
fn inputs(project_dir: &Path, files_read: &[PathBuf]) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = files_read.to_vec();
    files.push(project_dir.join("package.json"));
    files.extend(CONFIG_FILES.iter().map(|name| project_dir.join(name)).filter(|path| path.is_file()));
    let mut folders = vec![project_dir.join("public")];
    while let Some(folder) = folders.pop() {
        let Ok(entries) = fs::read_dir(&folder) else { continue };
        for entry in entries.flatten() {
            if entry.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() {
                folders.push(entry.path());
            } else if kind.is_file() {
                files.push(entry.path());
            }
        }
    }
    files.sort();
    files.dedup();
    files
}

/// Cheap to read, and changes whenever one of `files` does (or one is added or removed).
fn stamp(files: &[PathBuf]) -> FileStamp {
    let mut size = 0;
    let mut mtime = 0;
    for file in files {
        if let Ok(file_stamp) = FileStamp::read(file) {
            size += file_stamp.size + 1;
            mtime = mtime.max(file_stamp.mtime);
        }
    }
    FileStamp { size, mtime }
}

/// `blake3:…` of `files`: names and bytes of source files, names, sizes and times of the rest.
fn fingerprint(project_dir: &Path, files: &[PathBuf]) -> Result<String> {
    let mut hasher = blake3::Hasher::new();
    for file in files {
        let name = file.strip_prefix(project_dir).unwrap_or(file);
        hasher.update(name.to_string_lossy().as_bytes());
        hasher.update(&[0]);
        if !file.is_file() {
            hasher.update(b"missing");
            continue;
        }
        let extension = file.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if SOURCE_EXTENSIONS.contains(&extension.as_str()) {
            let bytes = fs::read(file).with_context(|| format!("can't read {}", file.display()))?;
            hasher.update(&(bytes.len() as u64).to_le_bytes());
            hasher.update(&bytes);
        } else {
            let file_stamp = FileStamp::read(file)?;
            hasher.update(&file_stamp.size.to_le_bytes());
            hasher.update(&file_stamp.mtime.to_le_bytes());
        }
    }
    Ok(format!("blake3:{}", hasher.finalize().to_hex()))
}

/// The build gets an empty `public/` (copying footage into every build would be slow);
/// point it at the project's own instead.
fn link_public(project_dir: &Path, build: &Path) -> Result<()> {
    let public = build.join("public");
    let _ = fs::remove_dir(&public);
    let source = project_dir.join("public");
    if !source.is_dir() {
        return Ok(());
    }
    #[cfg(unix)]
    std::os::unix::fs::symlink(&source, &public)?;
    #[cfg(windows)]
    std::os::windows::fs::symlink_dir(&source, &public).context(
        "can't link the project's public folder into the build (turn on Developer Mode in Windows settings)",
    )?;
    Ok(())
}

/// Remove all but the newest [`KEEP_BUILDS`] builds (always keeping `current`).
fn prune(builds: &Path, current: &str) {
    let Ok(entries) = fs::read_dir(builds) else { return };
    let mut folders: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
        .filter(|entry| entry.file_name() != current)
        .filter(|entry| !entry.file_name().to_string_lossy().starts_with("building-"))
        .filter_map(|entry| Some((entry.metadata().ok()?.modified().ok()?, entry.path())))
        .collect();
    folders.sort_by_key(|(modified, _)| std::cmp::Reverse(*modified));
    for (_, folder) in folders.into_iter().skip(KEEP_BUILDS - 1) {
        // Doesn't follow the `public` link: only the build goes.
        let _ = fs::remove_dir_all(folder);
    }
}

fn save_latest(builds: &Path, build: &Build) -> Result<()> {
    let path = builds.join("latest.json");
    let temporary = builds.join("latest.json.tmp");
    fs::write(&temporary, serde_json::to_string_pretty(build)?)?;
    fs::rename(temporary, path)?;
    Ok(())
}

fn builds_dir(dir: &Path, project: &str) -> PathBuf {
    dir.join(DATA_DIR).join(BUILDS_DIR).join(slug(project))
}

/// A project's folder name under `.notvid/remotion/`: `_` for the reviewed folder itself.
pub fn slug(project: &str) -> &str {
    if project.is_empty() { "_" } else { project }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_compositions_by_project_and_id() {
        assert_eq!(entry("", "Reel"), "Reel");
        assert_eq!(entry("promo", "Reel"), "promo/Reel");
        assert_eq!(split_entry("promo/Reel"), ("promo", "Reel"));
        assert_eq!(split_entry("Reel"), ("", "Reel"));
        assert!(is_entry("Reel") && is_entry("promo/Reel-9x16"));
        assert!(!is_entry("index.html") && !is_entry("a/b/Reel") && !is_entry(".x/Reel") && !is_entry(""));
    }

    #[test]
    fn finds_projects_by_their_package() {
        let dir = tempfile::tempdir().unwrap();
        let promo = dir.path().join("promo");
        fs::create_dir_all(&promo).unwrap();
        fs::write(promo.join("package.json"), r#"{"dependencies":{"remotion":"4.0.540"}}"#).unwrap();
        fs::create_dir_all(dir.path().join("site")).unwrap();
        fs::write(dir.path().join("site/package.json"), r#"{"dependencies":{"react":"19"}}"#).unwrap();
        assert_eq!(find_projects(dir.path()), vec!["promo".to_string()]);
        assert_eq!(find_projects(&promo), vec![String::new()]);
    }

    #[test]
    fn a_change_to_any_input_changes_the_fingerprint() {
        let dir = tempfile::tempdir().unwrap();
        let project = dir.path();
        fs::write(project.join("package.json"), "{}").unwrap();
        let data = project.join("data.json");
        fs::write(&data, r#"{"title":"A"}"#).unwrap();
        let files = inputs(project, std::slice::from_ref(&data));
        let before = fingerprint(project, &files).unwrap();
        fs::write(&data, r#"{"title":"B"}"#).unwrap();
        assert_ne!(before, fingerprint(project, &files).unwrap());
    }
}
