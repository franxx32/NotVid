//! The report as plain text, the way the agent sees it in its terminal.

use super::{Report, ReportNote};
use crate::model::{Anchor, Confidence, MediaKind, NoteKind};
use crate::time::timecode;
use std::fmt::Write;

/// ```text
/// ✓ Feedback received — 2 open notes in 1 video
///
///   intro.mp4 (v3, 24.00 s)
///     n1   frame  00:12.40 f372         Logo too close to the edge
///                                       ↳ .notvid/snapshots/n1.png · rect
///
///   poster.png (image, v1, 1200×800)
///     n2   area   on the picture        Title is cut off
///                                       ↳ .notvid/snapshots/n2.png · rect
///
///   voice.mp3 (audio, v1, 12.00 s)
///     n3   moment 00:04.50              Mouth click here
/// ```
///
/// After "Done" it says the review is over instead, and lists any notes still open.
pub fn report_text(report: &Report) -> String {
    let mut out = String::new();
    // `writeln!` into a String can't fail, so its result is ignored with `let _ =`.
    if report.done {
        let _ = writeln!(out, "✓ Review finished — the reviewer clicked Done. Don't ask for another review.");
        if report.open > 0 {
            let _ = writeln!(
                out,
                "  {} left open: mention them, but they weren't sent to fix.",
                plural(report.open, "note")
            );
        }
    } else {
        let _ = writeln!(
            out,
            "✓ Feedback received — {} in {}",
            plural(report.open, "open note"),
            plural(
                report.videos.len(),
                if report.videos.iter().all(|video| matches!(video.media, MediaKind::Video | MediaKind::Composition)) {
                    "video"
                } else {
                    "file"
                }
            )
        );
    }
    if let Some(message) = &report.message {
        let _ = writeln!(out, "\n  Note for all files: {message}");
    }
    for video in &report.videos {
        let about = match video.media {
            MediaKind::Video => format!("v{}, {:.2} s", video.version, video.duration),
            MediaKind::Image => format!("image, v{}, {}×{}", video.version, video.width, video.height),
            MediaKind::Audio => format!("audio, v{}, {:.2} s", video.version, video.duration),
            MediaKind::Composition => {
                let tool = if crate::composition::is_entry(&video.file) { "HyperFrames" } else { "Remotion" };
                format!("{tool} composition, live, v{}, {:.2} s", video.version, video.duration)
            }
        };
        let _ = writeln!(out, "\n  {} ({about})", video.file);
        for note in &video.notes {
            write_note(&mut out, video.media, note);
        }
    }
    if !report.done {
        out.push_str(NEXT_STEPS);
        if report.videos.iter().any(|video| video.media == MediaKind::Composition) {
            out.push_str(COMPOSITION_STEPS);
        }
    }
    out
}

const NEXT_STEPS: &str = "
Full details: ./notvid.json
Next: fix the notes and re-render. Then mark each one with
  npx notvid resolve <id> \"<what you changed>\"
If you cut or retimed a video or a sound, run this before re-rendering so notes stay in place:
  npx notvid retime <file> --cut START-END   (or --insert AT:LEN, --speed START-END:FACTOR)
";

/// A composition plays live: saving its files is the new version.
const COMPOSITION_STEPS: &str =
    "Live compositions (HyperFrames, Remotion) play in NotVid as they are: don't render them for the review.
Each save is a new version. If you change a composition's timing, run `npx notvid retime` before saving.
";

fn write_note(out: &mut String, media: MediaKind, note: &ReportNote) {
    let warning = match note.at.confidence {
        Some(Confidence::Unconfirmed) => "  (position unconfirmed)",
        Some(Confidence::Removed) => "  (this moment was cut)",
        _ => "",
    };
    let _ = writeln!(
        out,
        "    {:<4} {:<6} {:<20} {}{}",
        note.id,
        kind_label(media, note.kind),
        position_text(media, note.kind, &note.at),
        note.text,
        warning
    );
    if let Some(snapshot) = &note.snapshot {
        let shapes = if note.shapes.is_empty() { String::new() } else { format!(" · {}", note.shapes.join(", ")) };
        let _ = writeln!(out, "    {:<32} ↳ {snapshot}{shapes}", "");
    }
}

/// What a note is on, in the words for this kind of file: a frame of a video,
/// an area of an image, a moment of a sound.
fn kind_label(media: MediaKind, kind: NoteKind) -> &'static str {
    match (media, kind) {
        (MediaKind::Image, NoteKind::Frame) => "area",
        (MediaKind::Audio, NoteKind::Frame) => "moment",
        (MediaKind::Image | MediaKind::Audio, NoteKind::Video) => "whole",
        (_, kind) => kind.label(),
    }
}

/// `00:12.40 f372`, `00:03.00–00:05.50`, `on the picture` or `whole video`.
fn position_text(media: MediaKind, kind: NoteKind, at: &Anchor) -> String {
    match kind {
        NoteKind::Frame if media == MediaKind::Image => "on the picture".into(),
        NoteKind::Frame => match (at.t, at.frame) {
            (Some(t), Some(frame)) => format!("{} f{frame}", timecode(t)),
            (Some(t), None) => timecode(t),
            _ => "—".into(),
        },
        NoteKind::Range => match (at.start, at.end) {
            (Some(start), Some(end)) => format!("{}–{}", timecode(start), timecode(end)),
            _ => "—".into(),
        },
        NoteKind::Video => match media {
            MediaKind::Video | MediaKind::Composition => "whole video".into(),
            MediaKind::Image => "whole image".into(),
            MediaKind::Audio => "whole sound".into(),
        },
    }
}

/// `plural(1, "video")` → `1 video`, `plural(3, "video")` → `3 videos`.
fn plural(count: usize, word: &str) -> String {
    if count == 1 { format!("1 {word}") } else { format!("{count} {word}s") }
}
