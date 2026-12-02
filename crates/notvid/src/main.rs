//! `notvid`: review AI-made videos and send frame-accurate notes back to your coding agent.
//!
//! - [`cli`]: the command-line flags.
//! - [`commands`]: what each command does.
//! - [`server`]: the local web server behind the review page.
//! - The notes, versions and time maps live in the `notvid_core` crate.

mod cli;
mod commands;
mod server;

use clap::Parser;
use cli::{Cli, Command};
use std::process::ExitCode;

/// `#[tokio::main]` starts the async runtime the server runs on, then calls `main`.
#[tokio::main]
async fn main() -> ExitCode {
    let cli = Cli::parse();
    let result = match cli.command {
        None => commands::open::run(cli.open).await,
        Some(Command::Review { open, wait: false, .. }) => commands::open::run(open).await,
        Some(Command::Review { open, wait: true, json, timeout }) => commands::review::run(open, json, timeout).await,
        Some(Command::List { dir, all, json }) => commands::list::run(dir, all, json),
        Some(Command::Resolve { id, message, dir }) => commands::resolve::run(dir, &id, &message),
        Some(Command::Retime { file, cut, insert, speed, dir }) => {
            commands::retime::run(dir, &file, cut, insert, speed)
        }
        Some(Command::Guide) => commands::guide::run(),
    };
    match result {
        Ok(code) => code,
        Err(error) => {
            // `{:#}` prints the error with its causes on one line.
            eprintln!("notvid: {error:#}");
            ExitCode::FAILURE
        }
    }
}
