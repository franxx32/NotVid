//! Time maps: how moments in one render land on the next one.
//!
//! A time map is a list of [`Segment`]s, each saying "old `[a, b]` became
//! new `[c, d]`". Anything on the old timeline that no segment covers was cut.
//!
//! Example: cutting 5–10 s out of a 24 s video gives
//! `[ old 0–5 → new 0–5,  old 10–24 → new 5–19 ]`.

use crate::model::Segment;
use anyhow::{Result, bail};

/// Times closer than this count as equal (floating-point numbers are never exact).
const EPSILON: f64 = 1e-6;

/// "Nothing changed": every moment maps to itself.
pub fn identity(duration: f64) -> Vec<Segment> {
    vec![Segment { old: [0.0, duration], new: [0.0, duration] }]
}

/// Length of the timeline after the map is applied.
pub fn new_duration(map: &[Segment]) -> f64 {
    map.iter().map(|segment| segment.new[1]).fold(0.0, f64::max)
}

// ---------- building maps for one edit ----------

/// The map for removing `[start, end]`.
pub fn cut(duration: f64, start: f64, end: f64) -> Result<Vec<Segment>> {
    if !(0.0 <= start && start < end && end <= duration + EPSILON) {
        bail!("cut {start}-{end} is outside the video (0-{duration})");
    }
    let removed = end - start;
    let mut map = Vec::new();
    if start > EPSILON {
        map.push(Segment { old: [0.0, start], new: [0.0, start] });
    }
    if end < duration - EPSILON {
        map.push(Segment { old: [end, duration], new: [start, duration - removed] });
    }
    Ok(map)
}

/// The map for inserting `length` seconds of new material at `at`.
pub fn insert(duration: f64, at: f64, length: f64) -> Result<Vec<Segment>> {
    if !(0.0 <= at && at <= duration + EPSILON && length > 0.0) {
        bail!("insert at {at} for {length}s is outside the video (0-{duration})");
    }
    let mut map = Vec::new();
    if at > EPSILON {
        map.push(Segment { old: [0.0, at], new: [0.0, at] });
    }
    if at < duration - EPSILON {
        map.push(Segment { old: [at, duration], new: [at + length, duration + length] });
    }
    Ok(map)
}

/// The map for playing `[start, end]` at `factor` × speed (2.0 = twice as fast).
pub fn speed(duration: f64, start: f64, end: f64, factor: f64) -> Result<Vec<Segment>> {
    if !(0.0 <= start && start < end && end <= duration + EPSILON && factor > 0.0) {
        bail!("speed {start}-{end}:{factor} is outside the video (0-{duration})");
    }
    let new_length = (end - start) / factor;
    let shift = new_length - (end - start);
    let mut map = Vec::new();
    if start > EPSILON {
        map.push(Segment { old: [0.0, start], new: [0.0, start] });
    }
    map.push(Segment { old: [start, end], new: [start, start + new_length] });
    if end < duration - EPSILON {
        map.push(Segment { old: [end, duration], new: [end + shift, duration + shift] });
    }
    Ok(map)
}

/// Apply `first`, then `second` (whose "old" timeline is `first`'s "new" one).
/// This is how several `notvid retime` calls stack up.
pub fn compose(first: &[Segment], second: &[Segment]) -> Vec<Segment> {
    let mut combined = Vec::new();
    for a in first {
        for b in second {
            // The part of the middle timeline that both segments cover.
            let overlap_start = a.new[0].max(b.old[0]);
            let overlap_end = a.new[1].min(b.old[1]);
            if overlap_end - overlap_start > EPSILON {
                combined.push(Segment {
                    old: [back_through(a, overlap_start), back_through(a, overlap_end)],
                    new: [forward_through(b, overlap_start), forward_through(b, overlap_end)],
                });
            }
        }
    }
    combined.sort_by(|x, y| x.old[0].total_cmp(&y.old[0]));
    combined
}

// ---------- using a map ----------

/// Where old time `t` lands, or `None` if it was cut.
pub fn map_time(map: &[Segment], t: f64) -> Option<f64> {
    map.iter()
        .find(|segment| t >= segment.old[0] - EPSILON && t <= segment.old[1] + EPSILON)
        .map(|segment| forward_through(segment, t))
}

/// Where the old range `[start, end]` lands: the span of whatever survived, or `None`.
pub fn map_range(map: &[Segment], start: f64, end: f64) -> Option<(f64, f64)> {
    let mut result: Option<(f64, f64)> = None;
    for segment in map {
        let piece_start = start.max(segment.old[0]);
        let piece_end = end.min(segment.old[1]);
        if piece_end + EPSILON < piece_start {
            continue; // this segment doesn't touch the range
        }
        let new_start = forward_through(segment, piece_start);
        let new_end = forward_through(segment, piece_end);
        result = Some(match result {
            None => (new_start, new_end),
            Some((so_far_start, so_far_end)) => (so_far_start.min(new_start), so_far_end.max(new_end)),
        });
    }
    result
}

/// Parse `"5.00-10.00"` into `(5.0, 10.0)`.
pub fn parse_span(text: &str) -> Result<(f64, f64)> {
    let Some((start, end)) = text.split_once('-') else {
        bail!("expected START-END, got {text:?}");
    };
    Ok((start.trim().parse()?, end.trim().parse()?))
}

/// Old time → new time, inside one segment (straight-line scaling).
fn forward_through(segment: &Segment, old_time: f64) -> f64 {
    let old_length = segment.old[1] - segment.old[0];
    let fraction = if old_length <= EPSILON { 0.0 } else { (old_time - segment.old[0]) / old_length };
    segment.new[0] + fraction * (segment.new[1] - segment.new[0])
}

/// New time → old time, inside one segment.
fn back_through(segment: &Segment, new_time: f64) -> f64 {
    let new_length = segment.new[1] - segment.new[0];
    let fraction = if new_length <= EPSILON { 0.0 } else { (new_time - segment.new[0]) / new_length };
    segment.old[0] + fraction * (segment.old[1] - segment.old[0])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: f64, b: f64) -> bool {
        (a - b).abs() < 1e-6
    }

    #[test]
    fn cut_moves_later_notes_back() {
        let map = cut(24.0, 5.0, 10.0).unwrap();
        assert!(close(map_time(&map, 18.2).unwrap(), 13.2));
        assert!(close(map_time(&map, 2.0).unwrap(), 2.0));
        assert_eq!(map_time(&map, 7.0), None);
        assert!(close(new_duration(&map), 19.0));
    }

    #[test]
    fn range_partly_cut_keeps_what_survives() {
        let map = cut(24.0, 5.0, 10.0).unwrap();
        let (start, end) = map_range(&map, 3.0, 12.0).unwrap();
        assert!(close(start, 3.0) && close(end, 7.0));
        assert_eq!(map_range(&map, 6.0, 9.0), None);
    }

    #[test]
    fn insert_and_speed() {
        let map = insert(20.0, 4.0, 2.5).unwrap();
        assert!(close(map_time(&map, 10.0).unwrap(), 12.5));
        let map = speed(20.0, 2.0, 6.0, 2.0).unwrap();
        assert!(close(map_time(&map, 4.0).unwrap(), 3.0));
        assert!(close(map_time(&map, 10.0).unwrap(), 8.0));
    }

    #[test]
    fn compose_two_cuts() {
        let first = cut(24.0, 5.0, 10.0).unwrap(); // 24 s → 19 s
        let second = cut(19.0, 0.0, 1.0).unwrap(); // 19 s → 18 s
        let map = compose(&first, &second);
        assert!(close(map_time(&map, 18.2).unwrap(), 12.2));
        assert_eq!(map_time(&map, 0.5), None);
        assert!(close(new_duration(&map), 18.0));
    }

    #[test]
    fn parses_spans() {
        assert_eq!(parse_span("5.00-10.00").unwrap(), (5.0, 10.0));
        assert!(parse_span("5").is_err());
    }
}
