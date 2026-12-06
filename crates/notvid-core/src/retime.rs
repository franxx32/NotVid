//! `notvid retime`: the agent says how it changed the timing before re-rendering,
//! so notes can move to the right moment on the new render.

use crate::model::Project;
use crate::notes::find_video_mut;
use crate::timemap::{compose, cut, identity, insert, new_duration, parse_span, speed};
use anyhow::{Context, Result, bail};

/// One timing change.
#[derive(Debug, Clone, PartialEq)]
pub enum TimingChange {
    /// Removed `[start, end]`.
    Cut { start: f64, end: f64 },
    /// Added `length` seconds at `at`.
    Insert { at: f64, length: f64 },
    /// Played `[start, end]` at `factor` × speed.
    Speed { start: f64, end: f64, factor: f64 },
}

impl TimingChange {
    /// Read the CLI flags: `--cut 5-10`, `--insert 12:2.5`, `--speed 3-6:1.5`.
    pub fn from_flags(cut: Option<&str>, insert: Option<&str>, speed: Option<&str>) -> Result<Vec<TimingChange>> {
        let mut changes = Vec::new();
        if let Some(text) = cut {
            let (start, end) = parse_span(text)?;
            changes.push(TimingChange::Cut { start, end });
        }
        if let Some(text) = insert {
            let (at, length) = text.split_once(':').context("expected --insert AT:LENGTH")?;
            changes.push(TimingChange::Insert { at: at.parse()?, length: length.parse()? });
        }
        if let Some(text) = speed {
            let (span, factor) = text.split_once(':').context("expected --speed START-END:FACTOR")?;
            let (start, end) = parse_span(span)?;
            changes.push(TimingChange::Speed { start, end, factor: factor.parse()? });
        }
        if changes.is_empty() {
            bail!("say what changed: --cut, --insert or --speed");
        }
        Ok(changes)
    }
}

/// Record timing changes for the next render of `file`. Several calls stack up.
/// Returns the new length in seconds.
pub fn record_timing_changes(project: &mut Project, file: &str, changes: &[TimingChange]) -> Result<f64> {
    let video = find_video_mut(project, file)?;
    if !video.media.has_time() {
        bail!("{file} is an image: it has no timing to change");
    }
    let current_duration = video.latest().map(|version| version.duration).unwrap_or(0.0);
    if current_duration <= 0.0 {
        bail!("don't know how long {file} is (is ffprobe installed?)");
    }

    let mut map = video.pending_time_map.clone().unwrap_or_else(|| identity(current_duration));
    for change in changes {
        let duration = new_duration(&map);
        let step = match *change {
            TimingChange::Cut { start, end } => cut(duration, start, end)?,
            TimingChange::Insert { at, length } => insert(duration, at, length)?,
            TimingChange::Speed { start, end, factor } => speed(duration, start, end, factor)?,
        };
        map = compose(&map, &step);
    }

    let duration = new_duration(&map);
    video.pending_time_map = Some(map);
    Ok(duration)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::project_with_one_video;

    #[test]
    fn changes_stack_up() {
        let mut project = project_with_one_video(); // 24 s
        let cut_5s = TimingChange::from_flags(Some("5-10"), None, None).unwrap();
        let duration = record_timing_changes(&mut project, "intro.mp4", &cut_5s).unwrap();
        assert!((duration - 19.0).abs() < 1e-6);

        let add_1s = TimingChange::from_flags(None, Some("0:1"), None).unwrap();
        let duration = record_timing_changes(&mut project, "intro.mp4", &add_1s).unwrap();
        assert!((duration - 20.0).abs() < 1e-6);
    }
}
