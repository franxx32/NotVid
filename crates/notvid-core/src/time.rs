//! Small helpers for clock time and video time.

/// The current time as text, e.g. `2026-12-02T17:37:24Z`.
pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// Seconds as `MM:SS.cc`: `12.4` → `00:12.40`.
pub fn timecode(seconds: f64) -> String {
    let hundredths = (seconds.max(0.0) * 100.0).round() as u64;
    let minutes = hundredths / 6000;
    let rest = hundredths % 6000;
    format!("{:02}:{:02}.{:02}", minutes, rest / 100, rest % 100)
}

/// The frame shown at `seconds`, at `fps` frames per second.
pub fn frame_at(seconds: f64, fps: f64) -> u64 {
    (seconds * fps).round().max(0.0) as u64
}

/// The frame at `seconds`, or `None` when there are no frames (images, audio: `fps` is 0).
pub fn frame_for(seconds: f64, fps: f64) -> Option<u64> {
    if fps > 0.0 { Some(frame_at(seconds, fps)) } else { None }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timecode_formats() {
        assert_eq!(timecode(12.4), "00:12.40");
        assert_eq!(timecode(75.0), "01:15.00");
        assert_eq!(timecode(0.0), "00:00.00");
    }

    #[test]
    fn frames() {
        assert_eq!(frame_at(12.4, 30.0), 372);
        assert_eq!(frame_at(-1.0, 30.0), 0);
        assert_eq!(frame_for(12.4, 30.0), Some(372));
        assert_eq!(frame_for(12.4, 0.0), None);
    }
}
