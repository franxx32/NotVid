//! `notvid list`: print the notes.

use super::open_store;
use anyhow::Result;
use notvid_core::folder::sync_folder;
use notvid_core::report::{build_report, report_text};
use std::path::PathBuf;
use std::process::ExitCode;

pub fn run(dir: Option<PathBuf>, include_resolved: bool, json: bool) -> Result<ExitCode> {
    let store = open_store(dir.as_deref())?;
    // Pick up any new renders first, so positions are on the latest version.
    let folder = store.dir().to_path_buf();
    let (_, project) = store.update(|project| sync_folder(project, &folder))?;

    let report = build_report(&project, !include_resolved);
    if json {
        println!("{}", serde_json::to_string_pretty(&report)?);
    } else if report.videos.is_empty() {
        println!("No {}notes.", if include_resolved { "" } else { "open " });
    } else {
        let text = report_text(&report);
        print!("{}", text.replacen("✓ Feedback received — ", "", 1));
    }
    Ok(ExitCode::SUCCESS)
}
