//! The review round: "Send to agent", or "Done".

use crate::model::{Project, SessionStatus};
use crate::time::now;

/// The reviewer pressed "Send to agent". `review --wait` notices `round` going up.
pub fn submit(project: &mut Project, message: Option<String>) {
    end_round(project, SessionStatus::Submitted);
    // Keep the message only if it has some text in it.
    project.session.message = message.map(|text| text.trim().to_string()).filter(|text| !text.is_empty());
    project.session.undelivered = true;
}

/// An agent has the notes of `round`. (If the reviewer sent another one meanwhile, that one is still to be delivered.)
pub fn mark_delivered(project: &mut Project, round: u32) {
    if project.session.round == round {
        project.session.undelivered = false;
    }
}

/// Was a round sent while no agent was waiting, with notes still open? Then an agent that
/// asks now gets it. If everything in it is fixed already, there's nothing to deliver.
pub fn has_undelivered_round(project: &Project) -> bool {
    project.session.undelivered
        && project.videos.iter().any(|video| !video.missing && video.notes.iter().any(|note| note.is_open()))
}

/// The reviewer pressed "Done": the review is over. A waiting `review --wait` returns, and
/// tells the agent to stop asking for rounds.
pub fn finish(project: &mut Project) {
    end_round(project, SessionStatus::Done);
    project.session.message = None;
    project.session.undelivered = false;
}

fn end_round(project: &mut Project, status: SessionStatus) {
    let session = &mut project.session;
    session.round += 1;
    session.status = status;
    session.submitted_at = Some(now());
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::NoteKind;
    use crate::notes::{NewNote, add_note, resolve};
    use crate::test_support::project_with_one_video;

    fn project_with_a_note() -> Project {
        let mut project = project_with_one_video();
        let note = NewNote {
            file: "intro.mp4".into(),
            kind: NoteKind::Video,
            t: None,
            start: None,
            end: None,
            text: "Too loud".into(),
            shapes: vec![],
        };
        add_note(&mut project, note).unwrap();
        project
    }

    #[test]
    fn a_round_is_delivered_once() {
        let mut project = project_with_a_note();
        assert!(!has_undelivered_round(&project), "nothing sent yet");
        submit(&mut project, None);
        assert!(has_undelivered_round(&project));
        mark_delivered(&mut project, 1);
        assert!(!has_undelivered_round(&project));
    }

    #[test]
    fn delivering_an_old_round_leaves_the_newer_one() {
        let mut project = project_with_a_note();
        submit(&mut project, None);
        submit(&mut project, None);
        mark_delivered(&mut project, 1);
        assert!(has_undelivered_round(&project));
    }

    #[test]
    fn a_round_whose_notes_are_all_fixed_is_not_delivered() {
        let mut project = project_with_a_note();
        submit(&mut project, None);
        resolve(&mut project, "n1", "Turned it down", "agent").unwrap();
        assert!(!has_undelivered_round(&project));
    }
}
