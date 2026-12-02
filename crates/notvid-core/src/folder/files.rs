//! Video files on disk.

use anyhow::Result;
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

pub const VIDEO_EXTENSIONS: &[&str] = &["mp4", "mov", "m4v", "webm", "mkv", "avi"];

/// Does this file name end in a video extension? (Case doesn't matter.)
pub fn is_video(file_name: &str) -> bool {
    let extension = Path::new(file_name).extension().and_then(|e| e.to_str());
    match extension {
        Some(ext) => VIDEO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()),
        None => false,
    }
}

/// Names of the video files directly inside `dir` (not in subfolders), sorted.
/// Hidden files (starting with `.`) are skipped.
pub fn list_videos(dir: &Path) -> Result<Vec<String>> {
    let mut names = Vec::new();
    for entry in fs::read_dir(dir)? {
        let Ok(entry) = entry else { continue };
        let is_file = entry.file_type().map(|kind| kind.is_file()).unwrap_or(false);
        let Ok(name) = entry.file_name().into_string() else { continue };
        if is_file && !name.starts_with('.') && is_video(&name) {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}

/// Hash of the file's bytes, e.g. `blake3:9f2c…`.
pub fn hash_file(path: &Path) -> Result<String> {
    let mut hasher = blake3::Hasher::new();
    let mut file = fs::File::open(path)?;
    std::io::copy(&mut file, &mut hasher)?;
    Ok(format!("blake3:{}", hasher.finalize().to_hex()))
}

/// Size and modified time: cheap to read, and they change whenever the file is rewritten.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FileStamp {
    pub size: u64,
    /// Milliseconds since 1970.
    pub mtime: i64,
}

impl FileStamp {
    pub fn read(path: &Path) -> Result<Self> {
        let metadata = fs::metadata(path)?;
        let mtime = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|since_1970| since_1970.as_millis() as i64)
            .unwrap_or(0);
        Ok(FileStamp { size: metadata.len(), mtime })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_video_files() {
        assert!(is_video("a.MP4"));
        assert!(is_video("b.mov"));
        assert!(!is_video("notvid.json"));
    }
}
