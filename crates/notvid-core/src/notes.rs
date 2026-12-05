//! Adding, editing, moving and deleting notes.
//! Used by the review page (through the server) and by the CLI.

use crate::model::{Anchor, Confidence, Note, NoteKind, NoteStatus, Project, Resolution, SessionStatus, Shape, Video};
use crate::time::{frame_at, now};
use anyhow::{Context, Result, bail};
use serde::Deserialize;

/// A note as the review page sends it, before it gets an id.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewNote {
    pub file: String,
    pub kind: NoteKind,
    /// Frame notes: the time of the frame.
    #[serde(default)]
    pub t: Option<f64>,
    /// Range notes: start and end.
    #[serde(default)]
    pub start: Option<f64>,
    #[serde(default)]
    pub end: Option<f64>,
    pub text: String,
    #[serde(default)]
    pub shapes: Vec<Shape>,
}

/// Add a note to the latest version of its video. Returns the saved note.
pub fn add_note(project: &mut Project, new: NewNote) -> Result<Note> {
    let text = new.text.trim().to_string();
    if text.is_empty() {
        bail!("the note is empty");
    }
    let id = next_note_id(project);
    let video = find_video_mut(project, &new.file)?;
    let version = video.latest().context("video has no versions yet")?;

    let at = match new.kind {
        NoteKind::Frame => {
            let t = new.t.context("a frame note needs a time")?;
            Anchor { t: Some(t), frame: Some(frame_at(t, version.fps)), ..Anchor::default() }
        }
        NoteKind::Range => {
            let start = new.start.context("a range note needs a start")?;
            let end = new.end.context("a range note needs an end")?;
            if end <= start {
                bail!("range end must be after start");
            }
            Anchor { start: Some(start), end: Some(end), ..Anchor::default() }
        }
        NoteKind::Video => Anchor::default(),
    };
    let shapes = if new.kind == NoteKind::Frame { new.shapes } else { Vec::new() };

    let note = Note {
        id,
        kind: new.kind,
        version: version.v,
        at,
        text,
        shapes,
        snapshot: None,
        status: NoteStatus::Open,
        positions: Default::default(),
        resolution: None,
        created_at: now(),
    };
    video.notes.push(note.clone());
    // A new note means the review is going on again.
    project.session.status = SessionStatus::Reviewing;
    Ok(note)
}

pub fn edit_text(project: &mut Project, id: &str, text: &str) -> Result<()> {
    find_note_mut(project, id)?.text = text.trim().to_string();
    Ok(())
}

/// The agent (or you) marks a note fixed and says what changed.
pub fn resolve(project: &mut Project, id: &str, message: &str, by: &str) -> Result<()> {
    let note = find_note_mut(project, id)?;
    note.status = NoteStatus::Fixed;
    note.resolution = Some(Resolution { by: by.into(), message: message.trim().into(), at: now() });
    Ok(())
}

/// "Reopen" or "Looks good" in the review page. Reopening forgets the resolution.
pub fn set_status(project: &mut Project, id: &str, status: NoteStatus) -> Result<()> {
    let note = find_note_mut(project, id)?;
    note.status = status;
    if status == NoteStatus::Open {
        note.resolution = None;
    }
    Ok(())
}

/// A new place for a note, picked by the reviewer (dragging it on the timeline).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum NewPosition {
    /// For frame notes.
    Frame { t: f64 },
    /// For range notes.
    Range { start: f64, end: f64 },
}

/// Move a note on version `v`. A position the reviewer picked is trusted, so it
/// clears any "unconfirmed" warning, and positions on later versions (which were
/// worked out from the old spot) are dropped.
pub fn move_note(project: &mut Project, id: &str, v: u32, position: NewPosition) -> Result<()> {
    let video = find_video_with_note_mut(project, id)?;
    let version = video.version(v).with_context(|| format!("{} has no v{v}", video.file))?;
    let (fps, duration) = (version.fps, version.duration);
    // A duration of 0 means ffprobe couldn't read it, so we can't check the end.
    let inside_video = |t: f64| t >= 0.0 && (duration <= 0.0 || t <= duration + 1e-3);

    let note = video.notes.iter_mut().find(|note| note.id == id).expect("the video has this note");
    let mut anchor = note.anchor_for(v);
    match (note.kind, position) {
        (NoteKind::Range, NewPosition::Range { start, end }) => {
            if !(inside_video(start) && inside_video(end) && start < end) {
                bail!("range {start:.2}–{end:.2} s is outside the video ({duration:.2} s)");
            }
            anchor.start = Some(start);
            anchor.end = Some(end);
        }
        (NoteKind::Frame, NewPosition::Frame { t }) => {
            if !inside_video(t) {
                bail!("{t:.2} s is outside the video ({duration:.2} s)");
            }
            anchor.t = Some(t);
            anchor.frame = Some(frame_at(t, fps));
        }
        (NoteKind::Video, _) => bail!("a whole-video note has no position"),
        (kind, _) => bail!("a {} note can't take that position", kind.label()),
    }

    if v == note.version {
        anchor.confidence = None;
        note.at = anchor;
    } else {
        anchor.confidence = Some(Confidence::Same);
        note.positions.insert(v, anchor);
    }
    note.positions.retain(|version, _| *version <= v);
    Ok(())
}

/// Delete a note and return it (so the caller can remove its snapshot file).
pub fn delete_note(project: &mut Project, id: &str) -> Result<Note> {
    let video = find_video_with_note_mut(project, id)?;
    let index = video.notes.iter().position(|note| note.id == id).expect("the video has this note");
    Ok(video.notes.remove(index))
}

/// Put a deleted note back on `file` (undo on the review page). It keeps its id unless a newer
/// note took it, in which case it gets the next free one. It goes back in its place by `created_at`.
/// Returns the note as stored; the caller saves its snapshot file again.
pub fn restore_note(project: &mut Project, file: &str, mut note: Note) -> Result<Note> {
    if note.text.trim().is_empty() {
        bail!("a note needs some text");
    }
    let id_taken = project.videos.iter().any(|video| video.has_note(&note.id));
    if id_taken {
        note.id = next_note_id(project);
    }
    let video = find_video_mut(project, file)?;
    // Notes made in the same second have the same `created_at`; then the id number decides.
    let order = |n: &Note| (n.created_at.clone(), id_number(&n.id));
    let place = video.notes.iter().position(|other| order(other) > order(&note)).unwrap_or(video.notes.len());
    video.notes.insert(place, note.clone());
    Ok(note)
}

// ---------- finding things ----------
//
// `&mut` means "borrowed so it can be changed". The `'a` ("lifetime") says the
// returned reference lives as long as the project it was taken from.

pub fn find_video_mut<'a>(project: &'a mut Project, file: &str) -> Result<&'a mut Video> {
    project.videos.iter_mut().find(|video| video.file == file).with_context(|| format!("no video named {file}"))
}

pub fn find_note_mut<'a>(project: &'a mut Project, id: &str) -> Result<&'a mut Note> {
    project
        .videos
        .iter_mut()
        .flat_map(|video| video.notes.iter_mut())
        .find(|note| note.id == id)
        .with_context(|| format!("no note with id {id}"))
}

fn find_video_with_note_mut<'a>(project: &'a mut Project, id: &str) -> Result<&'a mut Video> {
    project.videos.iter_mut().find(|video| video.has_note(id)).with_context(|| format!("no note with id {id}"))
}

/// "n" plus one more than the highest number in use: n1, n2, n3…
fn next_note_id(project: &Project) -> String {
    let highest =
        project.videos.iter().flat_map(|video| &video.notes).filter_map(|note| id_number(&note.id)).max().unwrap_or(0);
    format!("n{}", highest + 1)
}

/// "n12" → 12.
fn id_number(id: &str) -> Option<u32> {
    id.strip_prefix('n')?.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::project_with_one_video;

    fn new_note(kind: NoteKind) -> NewNote {
        NewNote { file: "intro.mp4".into(), kind, t: None, start: None, end: None, text: "x".into(), shapes: vec![] }
    }

    #[test]
    fn notes_get_ids_and_frames() {
        let mut project = project_with_one_video();
        let frame_note = NewNote {
            t: Some(12.4),
            text: "Too bouncy".into(),
            shapes: vec![Shape::Rect { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
            ..new_note(NoteKind::Frame)
        };
        let note = add_note(&mut project, frame_note).unwrap();
        assert_eq!(note.id, "n1");
        assert_eq!(note.at.frame, Some(372));

        let note = add_note(&mut project, new_note(NoteKind::Video)).unwrap();
        assert_eq!(note.id, "n2");
    }

    #[test]
    fn a_deleted_note_comes_back_in_its_place() {
        let mut project = project_with_one_video();
        add_note(&mut project, new_note(NoteKind::Video)).unwrap();
        let second = add_note(&mut project, new_note(NoteKind::Video)).unwrap();
        add_note(&mut project, new_note(NoteKind::Video)).unwrap();

        let deleted = delete_note(&mut project, &second.id).unwrap();
        let restored = restore_note(&mut project, "intro.mp4", deleted.clone()).unwrap();
        assert_eq!(restored, deleted);
        let ids: Vec<&str> = project.videos[0].notes.iter().map(|note| note.id.as_str()).collect();
        assert_eq!(ids, ["n1", "n2", "n3"]);
    }

    #[test]
    fn a_restored_note_gets_a_new_id_if_its_own_was_reused() {
        let mut project = project_with_one_video();
        let first = add_note(&mut project, new_note(NoteKind::Video)).unwrap();
        let deleted = delete_note(&mut project, &first.id).unwrap();
        add_note(&mut project, new_note(NoteKind::Video)).unwrap(); // takes n1 again

        let restored = restore_note(&mut project, "intro.mp4", deleted).unwrap();
        assert_eq!(restored.id, "n2");
        assert!(restore_note(&mut project, "nope.mp4", restored).is_err());
    }

    #[test]
    fn empty_notes_are_refused() {
        let mut project = project_with_one_video();
        let empty = NewNote { text: "  ".into(), ..new_note(NoteKind::Video) };
        assert!(add_note(&mut project, empty).is_err());
    }

    #[test]
    fn reviewer_can_move_a_range() {
        let mut project = project_with_one_video();
        let range = NewNote { start: Some(2.0), end: Some(4.0), ..new_note(NoteKind::Range) };
        let note = add_note(&mut project, range).unwrap();

        move_note(&mut project, &note.id, 1, NewPosition::Range { start: 3.0, end: 6.5 }).unwrap();
        let anchor = find_note_mut(&mut project, &note.id).unwrap().anchor_for(1);
        assert_eq!((anchor.start, anchor.end), (Some(3.0), Some(6.5)));

        let past_the_end = NewPosition::Range { start: 5.0, end: 30.0 };
        assert!(move_note(&mut project, &note.id, 1, past_the_end).is_err());
        let backwards = NewPosition::Range { start: 5.0, end: 4.0 };
        assert!(move_note(&mut project, &note.id, 1, backwards).is_err());
        let wrong_kind = NewPosition::Frame { t: 1.0 };
        assert!(move_note(&mut project, &note.id, 1, wrong_kind).is_err());
    }
}
