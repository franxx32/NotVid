//! `notvid [dir]`: start (or reuse) the server and open the review page.

use super::open_store;
use crate::cli::OpenArgs;
use crate::server::{self, RunningServer, other_server};
use anyhow::Result;
use std::process::ExitCode;

pub async fn run(args: OpenArgs) -> Result<ExitCode> {
    match launch(&args, false).await? {
        Launched::Reused { url } => {
            eprintln!("NotVid is already open for this folder: {url}");
        }
        Launched::Started(server) => {
            eprintln!("NotVid is open at {}  (Ctrl-C or Done on the page to stop)", server.url());
            // `select!` waits for whichever comes first.
            tokio::select! {
                result = tokio::signal::ctrl_c() => result?,
                _ = server.state.quit.notified() => eprintln!("NotVid stopped: the reviewer clicked Done."),
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

/// What [`launch`] did.
#[allow(clippy::large_enum_variant)] // there is only ever one of these, so its size doesn't matter
pub enum Launched {
    /// Another `notvid` process already serves this folder.
    Reused { url: String },
    /// We started a server; it runs until this value is dropped.
    Started(RunningServer),
}

impl Launched {
    /// The review page's address.
    pub fn url(&self) -> String {
        match self {
            Launched::Reused { url } => url.clone(),
            Launched::Started(server) => server.url(),
        }
    }
}

/// Start the server, or reuse one already running for this folder, and open
/// the review page in the default browser.
pub async fn launch(args: &OpenArgs, agent_waiting: bool) -> Result<Launched> {
    let store = open_store(args.dir.as_deref())?;

    if let Some(url) = other_server::find_running(&store) {
        if !args.no_open {
            open_in_browser(&url);
        }
        return Ok(Launched::Reused { url });
    }

    let server = server::start(store, args.port, agent_waiting).await?;
    if !args.no_open {
        open_in_browser(&server.url());
    }
    Ok(Launched::Started(server))
}

/// Open `url` in the default browser. If that fails, the printed address still works.
fn open_in_browser(url: &str) {
    if let Err(error) = webbrowser::open(url) {
        eprintln!("notvid: couldn't open the browser ({error}); open {url} yourself");
    }
}
