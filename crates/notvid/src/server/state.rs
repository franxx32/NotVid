//! What every request handler can see.

use super::security;
use notvid_core::Store;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::Duration;
use tokio::sync::{Notify, broadcast};

/// Shared by all request handlers. Cloning it is cheap: every field is either
/// small or an `Arc` (a shared pointer), so all clones see the same data.
#[derive(Clone)]
pub struct ServerState {
    pub store: Arc<Store>,
    /// Sends the project's revision to every open page when the notes change.
    pub changes: broadcast::Sender<u64>,
    /// A `review --wait` in this process is waiting for "Send to agent".
    /// `AtomicBool` is a bool that many threads can read and write safely.
    pub agent_waiting_here: Arc<AtomicBool>,
    /// `review --wait` processes in other terminals that hold `/api/agent` open.
    pub agents_waiting_elsewhere: Arc<AtomicUsize>,
    /// How many review pages are connected right now.
    pub open_pages: Arc<AtomicUsize>,
    pub port: u16,
    /// Secret that proves a request comes from the reviewer's own tab or CLI.
    pub token: Arc<String>,
    /// Name of the cookie that carries the token.
    pub cookie_name: Arc<String>,
    /// The reviewer pressed "Done": `notvid` stops when this fires.
    pub quit: Arc<Notify>,
}

impl ServerState {
    pub fn new(store: Arc<Store>, port: u16, token: String, agent_waiting: bool) -> Self {
        let (changes, _) = broadcast::channel(64);
        ServerState {
            cookie_name: Arc::new(security::cookie_name(store.dir())),
            store,
            changes,
            agent_waiting_here: Arc::new(AtomicBool::new(agent_waiting)),
            agents_waiting_elsewhere: Arc::new(AtomicUsize::new(0)),
            open_pages: Arc::new(AtomicUsize::new(0)),
            port,
            token: Arc::new(token),
            quit: Arc::new(Notify::new()),
        }
    }

    /// Stop the server in a moment, after the current response has gone out.
    pub fn quit_soon(&self) {
        let quit = self.quit.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(300)).await;
            // `notify_one` is kept until someone waits, so it can't be missed.
            quit.notify_one();
        });
    }

    /// Is any agent waiting for this review? The page shows "Agent is waiting".
    pub fn is_agent_waiting(&self) -> bool {
        self.agent_waiting_here.load(Ordering::Relaxed) || self.agents_waiting_elsewhere.load(Ordering::Relaxed) > 0
    }

    pub fn stop_waiting(&self) {
        self.agent_waiting_here.store(false, Ordering::Relaxed);
    }

    pub fn open_page_count(&self) -> usize {
        self.open_pages.load(Ordering::Relaxed)
    }

    /// Tell open pages to reload the notes.
    pub fn notify_pages(&self, revision: u64) {
        // `send` fails when no page is listening; that's fine.
        let _ = self.changes.send(revision);
    }

    /// Tell open pages to reload, when something other than the notes changed.
    pub fn notify_pages_of_current_revision(&self) {
        let revision = self.store.read().map(|project| project.revision).unwrap_or(0);
        self.notify_pages(revision);
    }
}

/// Adds one to a counter now, and takes it away again when dropped.
/// Used to count open connections: the connection's stream owns the guard,
/// so when the connection closes, the count goes down by itself.
pub struct CountWhileAlive {
    counter: Arc<AtomicUsize>,
    on_drop: Option<Box<dyn Fn() + Send + Sync>>,
}

impl CountWhileAlive {
    pub fn new(counter: Arc<AtomicUsize>) -> Self {
        counter.fetch_add(1, Ordering::Relaxed);
        CountWhileAlive { counter, on_drop: None }
    }

    /// Also run `callback` after the count goes down.
    pub fn then(mut self, callback: impl Fn() + Send + Sync + 'static) -> Self {
        self.on_drop = Some(Box::new(callback));
        self
    }
}

impl Drop for CountWhileAlive {
    fn drop(&mut self) {
        self.counter.fetch_sub(1, Ordering::Relaxed);
        if let Some(callback) = &self.on_drop {
            callback();
        }
    }
}
