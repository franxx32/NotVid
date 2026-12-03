//! The report as plain text, the way the agent sees it in its terminal.

use super::{Report, ReportNote};
use crate::model::{Anchor, Confidence, NoteKind};
use crate::time::timecode;
use std::fmt::Write;

/// ```text
/// ✓ Feedback received — 2 open notes in 1 video
///
///   intro.mp4 (v3, 24.00 s)
///     n1   frame  00:12.40 f372         Logo too close to the edge
///                                       ↳ .notvid/snapshots/n1.png · rect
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
            plural(report.videos.len(), "video")
        );
    }
    if let Some(message) = &report.message {
        let _ = writeln!(out, "\n  Note for all videos: {message}");
    }
    for video in &report.videos {
        let _ = writeln!(out, "\n  {} (v{}, {:.2} s)", video.file, video.version, video.duration);
        for note in &video.notes {
            write_note(&mut out, note);
        }
    }
    if !report.done {
        out.push_str(NEXT_STEPS);
    }
    out
}

const NEXT_STEPS: &str = "
Full details: ./notvid.json
Next: fix the notes and re-render. Then mark each one with
  npx notvid resolve <id> \"<what you changed>\"
If you cut or retimed a video, run this before re-rendering so notes stay in place:
  npx notvid retime <file> --cut START-END   (or --insert AT:LEN, --speed START-END:FACTOR)
";

fn write_note(out: &mut String, note: &ReportNote) {
    let warning = match note.at.confidence {
        Some(Confidence::Unconfirmed) => "  (position unconfirmed)",
        Some(Confidence::Removed) => "  (this moment was cut)",
        _ => "",
    };
    let _ = writeln!(
        out,
        "    {:<4} {:<5}  {:<20} {}{}",
        note.id,
        note.kind.label(),
        position_text(note.kind, &note.at),
        note.text,
        warning
    );
    if let Some(snapshot) = &note.snapshot {
        let shapes = if note.shapes.is_empty() { String::new() } else { format!(" · {}", note.shapes.join(", ")) };
        let _ = writeln!(out, "    {:<32} ↳ {snapshot}{shapes}", "");
    }
}

/// `00:12.40 f372`, `00:03.00–00:05.50` or `whole video`.
fn position_text(kind: NoteKind, at: &Anchor) -> String {
    match kind {
        NoteKind::Frame => match (at.t, at.frame) {
            (Some(t), Some(frame)) => format!("{} f{frame}", timecode(t)),
            (Some(t), None) => timecode(t),
            _ => "—".into(),
        },
        NoteKind::Range => match (at.start, at.end) {
            (Some(start), Some(end)) => format!("{}–{}", timecode(start), timecode(end)),
            _ => "—".into(),
        },
        NoteKind::Video => "whole video".into(),
    }
}

/// `plural(1, "video")` → `1 video`, `plural(3, "video")` → `3 videos`.
fn plural(count: usize, word: &str) -> String {
    if count == 1 { format!("1 {word}") } else { format!("{count} {word}s") }
}
