//! Facts about a file, read with `ffprobe`: length, frame rate, size, codec.
//! Images have no length or frame rate; sounds have no frame rate or size (all 0).

use crate::model::MediaKind;
use anyhow::{Context, Result, bail};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::process::Command;

/// What ffprobe told us about a file.
#[derive(Debug, Clone, PartialEq)]
pub struct VideoInfo {
    pub duration: f64,
    pub fps: f64,
    pub width: u32,
    pub height: u32,
    pub codec: Option<String>,
}

impl VideoInfo {
    /// Used when ffprobe is missing or fails; the UI reads the real length and size from the player.
    pub fn unknown(media: MediaKind) -> Self {
        let fps = if matches!(media, MediaKind::Video | MediaKind::Composition) { 30.0 } else { 0.0 };
        VideoInfo { duration: 0.0, fps, width: 0, height: 0, codec: None }
    }
}

/// Read a file's facts. Errors if ffprobe is missing or can't read the file.
pub fn probe(file: &Path, media: MediaKind) -> Result<VideoInfo> {
    match media {
        MediaKind::Video => probe_video(file),
        MediaKind::Image => probe_image(file),
        MediaKind::Audio => probe_audio(file),
        MediaKind::Composition => probe_composition(file),
    }
}

/// A composition: what its root element says. No ffprobe needed.
fn probe_composition(page: &Path) -> Result<VideoInfo> {
    let info = crate::composition::read_info(page)?;
    Ok(VideoInfo { duration: info.duration, fps: info.fps, width: info.width, height: info.height, codec: None })
}

fn probe_video(file: &Path) -> Result<VideoInfo> {
    let parsed = run_ffprobe(
        file,
        "v:0",
        "stream=codec_name,width,height,avg_frame_rate,r_frame_rate,duration:format=duration",
    )?;
    let stream = parsed.streams.into_iter().next().context("no video stream")?;

    // Prefer the average frame rate; fall back to the nominal one, then to 30.
    let fps = stream
        .avg_frame_rate
        .as_deref()
        .and_then(parse_frame_rate)
        .or_else(|| stream.r_frame_rate.as_deref().and_then(parse_frame_rate))
        .unwrap_or(30.0);

    // The container's duration is the most reliable; the stream's is a fallback.
    let container_duration = parsed.format.and_then(|format| format.duration);
    let duration = container_duration.or(stream.duration).and_then(|text| text.parse().ok()).unwrap_or(0.0);

    Ok(VideoInfo {
        duration,
        fps,
        width: stream.width.unwrap_or(0),
        height: stream.height.unwrap_or(0),
        codec: stream.codec_name,
    })
}

/// An image: only its size and format. (ffprobe reads pictures as a one-frame video.)
fn probe_image(file: &Path) -> Result<VideoInfo> {
    let parsed = run_ffprobe(file, "v:0", "stream=codec_name,width,height")?;
    let stream = parsed.streams.into_iter().next().context("no picture in the file")?;
    Ok(VideoInfo {
        duration: 0.0,
        fps: 0.0,
        width: stream.width.unwrap_or(0),
        height: stream.height.unwrap_or(0),
        codec: stream.codec_name,
    })
}

/// A sound: its length and codec.
fn probe_audio(file: &Path) -> Result<VideoInfo> {
    let parsed = run_ffprobe(file, "a:0", "stream=codec_name,duration:format=duration")?;
    let container_duration = parsed.format.and_then(|format| format.duration);
    let stream = parsed.streams.into_iter().next().context("no audio stream")?;
    let duration = container_duration.or(stream.duration).and_then(|text| text.parse().ok()).unwrap_or(0.0);
    Ok(VideoInfo { duration, fps: 0.0, width: 0, height: 0, codec: stream.codec_name })
}

/// Run ffprobe on the first `stream` (`v:0`, `a:0`) and read the `entries` it prints as JSON.
fn run_ffprobe(file: &Path, stream: &str, entries: &str) -> Result<FfprobeOutput> {
    let ffprobe = find_ffprobe().context("ffprobe not found (install ffmpeg)")?;
    let output = Command::new(ffprobe)
        .args(["-v", "error", "-select_streams", stream, "-show_entries", entries, "-of", "json"])
        .arg(file)
        .output()
        .context("failed to run ffprobe")?;
    if !output.status.success() {
        bail!("ffprobe failed: {}", String::from_utf8_lossy(&output.stderr).trim());
    }
    Ok(serde_json::from_slice(&output.stdout)?)
}

/// Where ffprobe is: `NOTVID_FFPROBE`, then `ffprobe` on PATH, then the usual Homebrew places.
pub fn find_ffprobe() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("NOTVID_FFPROBE") {
        return Some(PathBuf::from(path));
    }
    let exe = if cfg!(windows) { "ffprobe.exe" } else { "ffprobe" };
    if let Some(search_path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&search_path) {
            let candidate = dir.join(exe);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe"]
        .iter()
        .map(PathBuf::from)
        .find(|path| path.is_file())
}

/// `"30000/1001"` → `29.97`. `None` for nonsense like `"0/0"`.
fn parse_frame_rate(text: &str) -> Option<f64> {
    let (numerator, denominator) = text.split_once('/').unwrap_or((text, "1"));
    let numerator: f64 = numerator.parse().ok()?;
    let denominator: f64 = denominator.parse().ok()?;
    if numerator > 0.0 && denominator > 0.0 { Some(numerator / denominator) } else { None }
}

// The parts of ffprobe's JSON output we read. Fields we don't list are ignored.

#[derive(Deserialize)]
struct FfprobeOutput {
    #[serde(default)]
    streams: Vec<FfprobeStream>,
    format: Option<FfprobeFormat>,
}

#[derive(Deserialize)]
struct FfprobeStream {
    codec_name: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    avg_frame_rate: Option<String>,
    r_frame_rate: Option<String>,
    duration: Option<String>,
}

#[derive(Deserialize)]
struct FfprobeFormat {
    duration: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_frame_rates() {
        assert_eq!(parse_frame_rate("30/1"), Some(30.0));
        assert!((parse_frame_rate("30000/1001").unwrap() - 29.97).abs() < 0.01);
        assert_eq!(parse_frame_rate("0/0"), None);
    }
}
