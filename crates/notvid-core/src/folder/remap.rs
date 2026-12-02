//! Moving a note from one render onto the next.

use crate::model::{Anchor, Confidence, NoteKind, Segment, Version};
use crate::time::frame_at;
use crate::timemap::{map_range, map_time};

/// How sure we can be about note positions on a new render.
/// - The agent reported a time map → `Agent`.
/// - The length didn't change (within one frame) → `Same`.
/// - Otherwise → `Unconfirmed`: the reviewer should check.
pub(super) fn confidence_for_new_render(previous: &Version, next: &Version, has_time_map: bool) -> Confidence {
    let one_frame = 1.0 / previous.fps.max(1.0);
    let same_length = (next.duration - previous.duration).abs() <= one_frame;
    if has_time_map {
        Confidence::Agent
    } else if same_length {
        Confidence::Same
    } else {
        Confidence::Unconfirmed
    }
}

/// Where a note at `from` lands on the new render.
///
/// `pub(super)` means "visible to the parent module (`folder`) only".
pub(super) fn move_anchor(
    kind: NoteKind,
    from: &Anchor,
    time_map: Option<&[Segment]>,
    confidence: Confidence,
    fps: f64,
) -> Anchor {
    if kind == NoteKind::Video {
        return Anchor { confidence: keep_warning(from, confidence), ..Anchor::default() };
    }

    let Some(map) = time_map else {
        // No time map: the note keeps its times. Recount the frame, in case the fps changed.
        return Anchor {
            frame: from.t.map(|t| frame_at(t, fps)),
            confidence: keep_warning(from, confidence),
            ..*from // `..*from` copies every other field from `from`
        };
    };

    match kind {
        NoteKind::Frame => match from.t.and_then(|t| map_time(map, t)) {
            Some(t) => Anchor {
                t: Some(t),
                frame: Some(frame_at(t, fps)),
                confidence: keep_warning(from, Confidence::Agent),
                ..Anchor::default()
            },
            None => cut_out(from),
        },
        NoteKind::Range => {
            let (Some(start), Some(end)) = (from.start, from.end) else { return *from };
            match map_range(map, start, end) {
                Some((start, end)) => Anchor {
                    start: Some(start),
                    end: Some(end),
                    confidence: keep_warning(from, Confidence::Agent),
                    ..Anchor::default()
                },
                None => cut_out(from),
            }
        }
        NoteKind::Video => unreachable!("handled above"),
    }
}

/// A note that was "unconfirmed" or "removed" keeps that warning until the
/// reviewer places it by hand, unless it is now removed.
fn keep_warning(from: &Anchor, new: Confidence) -> Option<Confidence> {
    let had_warning = matches!(from.confidence, Some(Confidence::Removed | Confidence::Unconfirmed));
    if had_warning && new != Confidence::Removed { from.confidence } else { Some(new) }
}

/// The moment was cut: keep the old times for reference, flagged as removed.
fn cut_out(from: &Anchor) -> Anchor {
    Anchor { confidence: Some(Confidence::Removed), ..*from }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::timemap::cut;

    #[test]
    fn agent_map_moves_frame_and_range_notes() {
        let map = cut(24.0, 5.0, 10.0).unwrap();
        let fps = 30.0;

        let frame = Anchor { t: Some(18.2), frame: Some(546), ..Default::default() };
        let moved = move_anchor(NoteKind::Frame, &frame, Some(&map), Confidence::Agent, fps);
        assert!((moved.t.unwrap() - 13.2).abs() < 1e-6);
        assert_eq!(moved.frame, Some(396));
        assert_eq!(moved.confidence, Some(Confidence::Agent));

        let inside_cut = Anchor { start: Some(6.0), end: Some(9.0), ..Default::default() };
        let moved = move_anchor(NoteKind::Range, &inside_cut, Some(&map), Confidence::Agent, fps);
        assert_eq!(moved.confidence, Some(Confidence::Removed));

        let after_cut = Anchor { start: Some(12.0), end: Some(14.0), ..Default::default() };
        let moved = move_anchor(NoteKind::Range, &after_cut, Some(&map), Confidence::Agent, fps);
        assert!((moved.start.unwrap() - 7.0).abs() < 1e-6);
    }

    #[test]
    fn unconfirmed_without_map_stays_put() {
        let from = Anchor { t: Some(10.0), frame: Some(300), ..Default::default() };
        let first = move_anchor(NoteKind::Frame, &from, None, Confidence::Unconfirmed, 30.0);
        assert_eq!(first.t, Some(10.0));
        assert_eq!(first.confidence, Some(Confidence::Unconfirmed));

        let second = move_anchor(NoteKind::Frame, &first, None, Confidence::Same, 30.0);
        assert_eq!(second.confidence, Some(Confidence::Unconfirmed), "the warning stays");
    }
}
