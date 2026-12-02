//! The review round: "Send to agent".

use crate::model::{Project, SessionStatus};
use crate::time::now;

/// The reviewer pressed "Send to agent". `review --wait` notices `round` going up.
pub fn submit(project: &mut Project, message: Option<String>) {
    let session = &mut project.session;
    session.round += 1;
    session.status = SessionStatus::Submitted;
    session.submitted_at = Some(now());
    // Keep the message only if it has some text in it.
    session.message = message.map(|text| text.trim().to_string()).filter(|text| !text.is_empty());
}
