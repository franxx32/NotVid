//! The command-line flags. `clap` reads them from the `#[derive(Parser)]`
//! structs below; each `///` comment becomes the help text in `notvid --help`.

use clap::{Args, Parser, Subcommand};
use std::path::PathBuf;

#[derive(Parser)]
#[command(
    name = "notvid",
    version,
    about = "Review AI-made videos and send frame-accurate notes back to your coding agent",
    after_help = "Coding agents: run `notvid guide` to learn the review loop.",
    args_conflicts_with_subcommands = true
)]
pub struct Cli {
    #[command(subcommand)]
    pub command: Option<Command>,
    /// Flags for plain `notvid [dir]`, which opens the review.
    #[command(flatten)]
    pub open: OpenArgs,
}

#[derive(Args, Clone)]
pub struct OpenArgs {
    /// Folder with the videos (default: current folder)
    pub dir: Option<PathBuf>,
    /// Don't open the review page in the browser
    #[arg(long)]
    pub no_open: bool,
    /// Port for the local server (default: the last one used, else 4747, else any free port)
    #[arg(long, default_value_t = 0)]
    pub port: u16,
}

#[derive(Subcommand)]
pub enum Command {
    /// Open the review and, with --wait, block until feedback is sent (for agents)
    Review {
        #[command(flatten)]
        open: OpenArgs,
        /// Wait for "Send to agent", then print the notes and exit
        #[arg(long)]
        wait: bool,
        /// Print the notes as JSON
        #[arg(long)]
        json: bool,
        /// Give up after this many seconds (exit code 3)
        #[arg(long)]
        timeout: Option<u64>,
    },
    /// Print the notes
    List {
        /// Folder with the videos (default: current folder)
        dir: Option<PathBuf>,
        /// Include fixed and accepted notes
        #[arg(long)]
        all: bool,
        /// Print the notes as JSON
        #[arg(long)]
        json: bool,
    },
    /// Mark a note fixed and say what you changed
    Resolve {
        /// The note id, e.g. n3
        id: String,
        /// What you changed, shown to the reviewer
        message: String,
        /// Folder with the videos (default: current folder)
        #[arg(long)]
        dir: Option<PathBuf>,
    },
    /// Report a timing change before re-rendering, so notes stay on the right moment
    Retime {
        /// The video file (a path, or a name inside --dir)
        file: PathBuf,
        /// Removed a section: START-END in seconds, e.g. 5.00-10.00
        #[arg(long)]
        cut: Option<String>,
        /// Added material: AT:LENGTH, e.g. 12.00:2.50
        #[arg(long)]
        insert: Option<String>,
        /// Changed speed: START-END:FACTOR, e.g. 3.00-6.00:1.5
        #[arg(long)]
        speed: Option<String>,
        /// Folder with the videos (default: the video's folder)
        #[arg(long)]
        dir: Option<PathBuf>,
    },
    /// Print the guide for coding agents: installing NotVid and the review loop
    Guide,
}
