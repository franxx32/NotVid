//! The review round: "Send to agent", or "Done".

use crate::model::{Project, SessionStatus};
use crate::time::now;

/// The reviewer pressed "Send to agent". `review --wait` notices `round` going up.
pub fn submit(project: &mut Project, message: Option<String>) {
    end_round(project, SessionStatus::Submitted);
    // Keep the message only if it has some text in it.
    project.session.message = message.map(|text| text.trim().to_string()).filter(|text| !text.is_empty());
}

/// The reviewer pressed "Done": the review is over. A waiting `review --wait` returns, and
/// tells the agent to stop asking for rounds.
pub fn finish(project: &mut Project) {
    end_round(project, SessionStatus::Done);
    project.session.message = None;
}

fn end_round(project: &mut Project, status: SessionStatus) {
    let session = &mut project.session;
    session.round += 1;
    session.status = status;
    session.submitted_at = Some(now());
}
