//! `notvid review --wait`: for agents. Opens the review, blocks until the
//! reviewer presses "Send to agent" (or "Done"), then prints the notes.

use super::open::{Launched, launch};
use super::open_store;
use crate::cli::OpenArgs;
use crate::server::other_server;
use anyhow::Result;
use notvid_core::report::{build_report, report_text};
use std::process::ExitCode;
use std::time::{Duration, Instant};

/// Exit code when `--timeout` runs out.
const TIMED_OUT: u8 = 3;
const CHECK_EVERY: Duration = Duration::from_millis(400);

pub async fn run(args: OpenArgs, json: bool, timeout_seconds: Option<u64>) -> Result<ExitCode> {
    let store = open_store(args.dir.as_deref())?;
    // "Send to agent" bumps the round; we wait for it to go past this one.
    let round_at_start = store.read()?.session.round;

    let launched = launch(&args, true).await?;
    let url = match &launched {
        Launched::Started(server) => server.sign_in_url(),
        Launched::Reused { url } => {
            // Tell the other server's page that an agent is waiting.
            other_server::hold_agent_lease(&store);
            url.clone()
        }
    };
    eprintln!("NotVid is open at {url}");
    eprintln!("Waiting for feedback… (the reviewer clicks \"Send to agent\" or \"Done\")");

    let deadline = timeout_seconds.map(|seconds| Instant::now() + Duration::from_secs(seconds));
    loop {
        tokio::time::sleep(CHECK_EVERY).await;

        let project = store.read()?;
        if project.session.round > round_at_start {
            let report = build_report(&project, true);
            if json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                print!("{}", report_text(&report));
            }
            if let Launched::Started(server) = &launched {
                server.state.stop_waiting();
                // Let the page see the final state before the server goes away.
                tokio::time::sleep(Duration::from_millis(300)).await;
            }
            return Ok(ExitCode::SUCCESS);
        }

        if deadline.is_some_and(|deadline| Instant::now() > deadline) {
            eprintln!("notvid: timed out waiting for feedback");
            return Ok(ExitCode::from(TIMED_OUT));
        }
    }
}
