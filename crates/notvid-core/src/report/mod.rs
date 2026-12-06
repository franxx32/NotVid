//! What the agent reads after "Send to agent": every note, placed on each
//! video's latest version. Printed as JSON (`--json`) or as text ([`text`]).

mod text;

pub use text::report_text;

use crate::model::{Anchor, MediaKind, Note, NoteKind, NoteStatus, Project, SessionStatus, Version, Video};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    /// Which "Send to agent" this is (1, 2, 3…).
    pub round: u32,
    /// The reviewer pressed "Done": the review is over, don't ask for another round.
    pub done: bool,
    /// The reviewer's note for all videos.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// How many open notes there are in total.
    pub open: usize,
    pub videos: Vec<ReportVideo>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportVideo {
    pub file: String,
    /// "video", "image" or "audio".
    pub media: MediaKind,
    pub version: u32,
    pub duration: f64,
    pub fps: f64,
    pub width: u32,
    pub height: u32,
    pub notes: Vec<ReportNote>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportNote {
    pub id: String,
    pub kind: NoteKind,
    #[serde(flatten)]
    pub at: Anchor,
    pub text: String,
    /// Just the shape names ("rect", "arrow"…); the snapshot PNG shows the drawing.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub shapes: Vec<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<String>,
    pub status: NoteStatus,
}

/// Build the report. With `only_open`, fixed and accepted notes are left out.
/// Videos without any (matching) notes are left out too.
pub fn build_report(project: &Project, only_open: bool) -> Report {
    let videos: Vec<ReportVideo> = project
        .videos
        .iter()
        .filter(|video| !video.missing)
        .filter_map(|video| report_video(video, only_open))
        .collect();
    let open = videos.iter().flat_map(|video| &video.notes).filter(|note| note.status == NoteStatus::Open).count();
    Report {
        round: project.session.round,
        done: project.session.status == SessionStatus::Done,
        message: project.session.message.clone(),
        open,
        videos,
    }
}

/// `None` when the video has nothing to report.
fn report_video(video: &Video, only_open: bool) -> Option<ReportVideo> {
    let latest = video.latest()?; // `?` on an Option: return `None` early if there is no version
    let notes: Vec<ReportNote> =
        video.notes.iter().filter(|note| !only_open || note.is_open()).map(|note| report_note(note, latest)).collect();
    if notes.is_empty() {
        return None;
    }
    Some(ReportVideo {
        file: video.file.clone(),
        media: video.media,
        version: latest.v,
        duration: latest.duration,
        fps: latest.fps,
        width: latest.width,
        height: latest.height,
        notes,
    })
}

fn report_note(note: &Note, latest: &Version) -> ReportNote {
    ReportNote {
        id: note.id.clone(),
        kind: note.kind,
        at: note.anchor_for(latest.v),
        text: note.text.clone(),
        shapes: note.shapes.iter().map(|shape| shape.name()).collect(),
        snapshot: note.snapshot.clone(),
        status: note.status,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::{NewNote, add_note, resolve};
    use crate::test_support::project_with_one_video;

    #[test]
    fn fixed_notes_leave_the_open_report() {
        let mut project = project_with_one_video();
        for text in ["Too bouncy", "Music too loud"] {
            let note = NewNote {
                file: "intro.mp4".into(),
                kind: NoteKind::Video,
                t: None,
                start: None,
                end: None,
                text: text.into(),
                shapes: vec![],
            };
            add_note(&mut project, note).unwrap();
        }
        resolve(&mut project, "n1", "Replaced with a fade", "agent").unwrap();

        let report = build_report(&project, true);
        assert_eq!(report.open, 1);
        assert!(report_text(&report).contains("Music too loud"));
        assert!(!report_text(&report).contains("Too bouncy"));
    }

    #[test]
    fn done_says_the_review_is_over() {
        let mut project = project_with_one_video();
        crate::session::finish(&mut project);

        let report = build_report(&project, true);
        assert!(report.done);
        assert_eq!(report.round, 1);
        let text = report_text(&report);
        assert!(text.contains("Review finished"));
        assert!(!text.contains("npx notvid resolve"));
    }

    #[test]
    fn a_new_note_after_done_starts_reviewing_again() {
        let mut project = project_with_one_video();
        crate::session::finish(&mut project);
        let note = NewNote {
            file: "intro.mp4".into(),
            kind: NoteKind::Video,
            t: None,
            start: None,
            end: None,
            text: "One more thing".into(),
            shapes: vec![],
        };
        add_note(&mut project, note).unwrap();
        assert!(!build_report(&project, true).done);
    }
}
