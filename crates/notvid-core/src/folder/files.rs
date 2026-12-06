//! The files under review (videos, images, sounds) on disk.

use crate::model::MediaKind;
use anyhow::Result;
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

pub const VIDEO_EXTENSIONS: &[&str] = &["mp4", "mov", "m4v", "webm", "mkv", "avi"];
/// Pictures a browser can show. Not SVG: opened from our own address, an SVG
/// could run scripts with the reviewer's sign-in.
pub const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"];
pub const AUDIO_EXTENSIONS: &[&str] = &["mp3", "wav", "ogg", "oga", "opus", "m4a", "aac", "flac"];

/// What kind of file this name is, from its extension (case doesn't matter).
/// `None` for files NotVid doesn't review.
///
/// The extension decides, not what ffprobe finds inside: an MP3 with cover art
/// has a picture stream, but it's still a sound.
pub fn media_kind(file_name: &str) -> Option<MediaKind> {
    let extension = Path::new(file_name).extension()?.to_str()?.to_ascii_lowercase();
    let extension = extension.as_str();
    if VIDEO_EXTENSIONS.contains(&extension) {
        Some(MediaKind::Video)
    } else if IMAGE_EXTENSIONS.contains(&extension) {
        Some(MediaKind::Image)
    } else if AUDIO_EXTENSIONS.contains(&extension) {
        Some(MediaKind::Audio)
    } else {
        None
    }
}

/// Is this a file NotVid reviews (a video, an image or a sound)?
pub fn is_media(file_name: &str) -> bool {
    media_kind(file_name).is_some()
}

/// Names of the files to review directly inside `dir` (not in subfolders), sorted.
/// Hidden files (starting with `.`) are skipped.
pub fn list_media(dir: &Path) -> Result<Vec<String>> {
    let mut names = Vec::new();
    for entry in fs::read_dir(dir)? {
        let Ok(entry) = entry else { continue };
        let is_file = entry.file_type().map(|kind| kind.is_file()).unwrap_or(false);
        let Ok(name) = entry.file_name().into_string() else { continue };
        if is_file && !name.starts_with('.') && is_media(&name) {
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
    fn tells_videos_images_and_sounds_apart() {
        assert_eq!(media_kind("a.MP4"), Some(MediaKind::Video));
        assert_eq!(media_kind("b.mov"), Some(MediaKind::Video));
        assert_eq!(media_kind("poster.JPG"), Some(MediaKind::Image));
        assert_eq!(media_kind("cover.jpeg"), Some(MediaKind::Image));
        assert_eq!(media_kind("frame.webp"), Some(MediaKind::Image));
        assert_eq!(media_kind("song.mp3"), Some(MediaKind::Audio));
        assert_eq!(media_kind("take.wav"), Some(MediaKind::Audio));
        assert_eq!(media_kind("voice.ogg"), Some(MediaKind::Audio));
        assert_eq!(media_kind("logo.svg"), None);
        assert_eq!(media_kind("notvid.json"), None);
        assert_eq!(media_kind("README"), None);
        assert!(!is_media("notvid.json"));
    }
}
