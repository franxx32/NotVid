//! Moving a note from one render onto the next.

use crate::model::{Anchor, Confidence, NoteKind, Segment, Version};
use crate::time::frame_for;
use crate::timemap::{map_range, map_time};

/// A sound has no frames: lengths this close count as the same.
const SAME_LENGTH_WITHOUT_FRAMES: f64 = 0.02;

/// How sure we can be about note positions on a new render.
/// - The picture changed shape (say, an image was cropped) → `Unconfirmed`:
///   drawings may no longer sit on what they pointed at.
/// - The agent reported a time map → `Agent`.
/// - The length didn't change (within one frame) → `Same`.
/// - Otherwise → `Unconfirmed`: the reviewer should check.
pub(super) fn confidence_for_new_render(previous: &Version, next: &Version, has_time_map: bool) -> Confidence {
    let tolerance = if previous.fps > 0.0 { 1.0 / previous.fps } else { SAME_LENGTH_WITHOUT_FRAMES };
    let same_length = (next.duration - previous.duration).abs() <= tolerance;
    if !same_shape(previous, next) {
        Confidence::Unconfirmed
    } else if has_time_map {
        Confidence::Agent
    } else if same_length {
        Confidence::Same
    } else {
        Confidence::Unconfirmed
    }
}

/// Same width-to-height ratio (to 1%), so 0–1 drawing coordinates still point at the same place.
/// A size we couldn't read (0) counts as the same.
fn same_shape(previous: &Version, next: &Version) -> bool {
    if previous.width == 0 || previous.height == 0 || next.width == 0 || next.height == 0 {
        return true;
    }
    let ratio = |version: &Version| version.width as f64 / version.height as f64;
    (ratio(previous) / ratio(next) - 1.0).abs() < 0.01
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
            frame: from.t.and_then(|t| frame_for(t, fps)),
            confidence: keep_warning(from, confidence),
            ..*from // `..*from` copies every other field from `from`
        };
    };

    match kind {
        NoteKind::Frame => match from.t.and_then(|t| map_time(map, t)) {
            Some(t) => Anchor {
                t: Some(t),
                frame: frame_for(t, fps),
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
    fn a_reshaped_picture_needs_a_check() {
        let version = |width, height, duration| Version {
            v: 1,
            hash: String::new(),
            duration,
            fps: 0.0,
            width,
            height,
            codec: None,
            seen_at: String::new(),
            size: 0,
            mtime: 0,
            time_map: None,
            time_map_source: None,
        };
        let image = version(1200, 800, 0.0);
        assert_eq!(confidence_for_new_render(&image, &version(600, 400, 0.0), false), Confidence::Same, "only smaller");
        assert_eq!(
            confidence_for_new_render(&image, &version(800, 800, 0.0), false),
            Confidence::Unconfirmed,
            "cropped"
        );

        let sound = version(0, 0, 12.0);
        assert_eq!(confidence_for_new_render(&sound, &version(0, 0, 12.01), false), Confidence::Same);
        assert_eq!(confidence_for_new_render(&sound, &version(0, 0, 9.0), false), Confidence::Unconfirmed);
    }

    #[test]
    fn audio_notes_have_no_frame() {
        let from = Anchor { t: Some(4.0), ..Default::default() };
        let map = cut(12.0, 1.0, 2.0).unwrap();
        let moved = move_anchor(NoteKind::Frame, &from, Some(&map), Confidence::Agent, 0.0);
        assert_eq!((moved.t, moved.frame), (Some(3.0), None));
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
