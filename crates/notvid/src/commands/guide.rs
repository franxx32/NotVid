//! `notvid guide`: print the guide for coding agents.

use anyhow::Result;
use std::process::ExitCode;

/// `include_str!` copies the file into the binary when it is compiled,
/// so the guide works offline and always matches this version of NotVid.
const GUIDE: &str = include_str!("../../../../docs/agent-guide.md");

pub fn run() -> Result<ExitCode> {
    print!("{GUIDE}");
    Ok(ExitCode::SUCCESS)
}
