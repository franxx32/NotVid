//! `notvid review --wait`: for agents. Opens the review, blocks until the
//! reviewer presses "Send to agent" (or "Done"), then prints the notes.

use super::open::{Launched, launch};
use super::open_store;
use crate::cli::OpenArgs;
use crate::server::other_server::{self, AgentLease};
use anyhow::Result;
use notvid_core::folder::sync_folder;
use notvid_core::model::Project;
use notvid_core::report::{build_report, report_text};
use notvid_core::{Store, session};
use std::process::ExitCode;
use std::time::{Duration, Instant};

/// Exit code when `--timeout` runs out.
const TIMED_OUT: u8 = 3;
const CHECK_EVERY: Duration = Duration::from_millis(400);

pub async fn run(args: OpenArgs, json: bool, timeout_seconds: Option<u64>) -> Result<ExitCode> {
    let store = open_store(args.dir.as_deref())?;
    let project = store.read()?;
    // Notes sent while no agent was waiting: here they are, no need to wait for another round.
    if session::has_undelivered_round(&project) {
        eprintln!("These notes were sent before you asked:");
        let dir = store.dir().to_path_buf();
        // Pick up any new renders first, so positions are on the latest version.
        let (_, project) = store.update(|project| sync_folder(project, &dir))?;
        deliver(&store, &project, json)?;
        return Ok(ExitCode::SUCCESS);
    }
    // "Send to agent" bumps the round; we wait for it to go past this one.
    let round_at_start = project.session.round;

    let (mut launched, mut lease) = open_review(&store, &args).await?;
    eprintln!("NotVid is open at {}", launched.url());
    eprintln!("Waiting for feedback… (the reviewer clicks \"Send to agent\" or \"Done\")");

    let deadline = timeout_seconds.map(|seconds| Instant::now() + Duration::from_secs(seconds));
    loop {
        tokio::time::sleep(CHECK_EVERY).await;

        let project = store.read()?;
        if project.session.round > round_at_start {
            deliver(&store, &project, json)?;
            if let Launched::Started(server) = &launched {
                server.state.stop_waiting();
                // Let the page get its answer and see the final state before the server goes away.
                tokio::time::sleep(Duration::from_millis(1000)).await;
            }
            return Ok(ExitCode::SUCCESS);
        }

        // The server we shared stopped (its `notvid` was closed), so nothing can be sent any more:
        // run one ourselves. It takes the same port, so a page that is still open reconnects.
        if lease.as_ref().is_some_and(|lease| lease.is_lost()) {
            let quietly = OpenArgs { no_open: true, ..args.clone() };
            // If it fails, `lease` is still lost and the next turn of the loop tries again.
            if let Ok(reopened) = open_review(&store, &quietly).await {
                (launched, lease) = reopened;
                eprintln!("NotVid was closed; it is open again at {}", launched.url());
            }
        }

        if deadline.is_some_and(|deadline| Instant::now() > deadline) {
            eprintln!("notvid: timed out waiting for feedback");
            return Ok(ExitCode::from(TIMED_OUT));
        }
    }
}

/// Start the server, or share the one another `notvid` runs for this folder. Then its page is
/// told that an agent is waiting, for as long as the returned lease holds.
async fn open_review(store: &Store, args: &OpenArgs) -> Result<(Launched, Option<AgentLease>)> {
    let launched = launch(args, true).await?;
    let lease = matches!(launched, Launched::Reused { .. }).then(|| other_server::hold_agent_lease(store));
    Ok((launched, lease))
}

/// Print the open notes for the agent, and record that it has them.
fn deliver(store: &Store, project: &Project, json: bool) -> Result<()> {
    let report = build_report(project, true);
    if json {
        println!("{}", serde_json::to_string_pretty(&report)?);
    } else {
        print!("{}", report_text(&report));
    }
    store.update(|project| {
        session::mark_delivered(project, report.round);
        Ok(())
    })?;
    Ok(())
}
