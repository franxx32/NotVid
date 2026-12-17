# Reading the code

A guide for finding your way around NotVid, written for someone who is new to Rust.

## The rules the code follows

- **One job per file.** A file's name says what it does (`store.rs` reads and writes `notvid.json`; `timemap.rs` maps times between renders). If a file starts doing two jobs, it gets split.
- **Logic doesn't know about transport.** `notvid-core` has no HTTP and no CLI. The CLI commands and the HTTP handlers are thin: they read input, call one core function, and print or return the result. So the same rule (say, "resolving a note marks it fixed and records who did it") lives in exactly one place.
- **Names over comments.** Functions are named for what they do (`mark_missing_videos`, `confidence_for_new_render`). Comments explain *why*, or a Rust idiom you might not know yet.
- **Small, flat functions.** Early returns (`?`, `let … else`) instead of deep nesting. When a function needs a paragraph to explain, it's usually two functions.
- **Types say what's allowed.** `enum NoteKind { Frame, Range, Video }` instead of a string; `enum NewPosition { Frame { t }, Range { start, end } }` so you can't move a range note with one time.
- **UI: hooks hold logic, components draw.** `review/useDraft.ts` knows what a draft is; `composer/FloatingComposer.tsx` only shows it.

## Where to start reading

Read in this order; each step uses only things from the steps before it.

1. **`crates/notvid-core/src/model/`** – the data: `Project` → `Video` → `Version` and `Note`. This is exactly what `notvid.json` holds.
2. **`crates/notvid-core/src/store.rs`** – how the file is read, and how `Store::update` changes it safely (a lock, then write to a temp file and rename).
3. **`crates/notvid-core/src/notes.rs`** – adding, editing, moving, resolving and deleting notes. Plain functions that take `&mut Project`.
4. **`crates/notvid-core/src/timemap.rs`** and **`folder/`** – what happens when the agent re-renders a video: a new `Version`, and every note's time moved through the time map.
5. **`crates/notvid/src/main.rs`** → **`commands/`** – each CLI command is one small file with a `run` function.
6. **`crates/notvid/src/server/`** – the local web server. Start at `mod.rs` (`start`), then `routes.rs` (which URL goes where), then `api.rs` (the handlers).

```
crates/notvid-core/src/          the rules; no HTTP, no CLI
  lib.rs                         module list and overview
  model/                         Project, Video, Version, Note (= notvid.json)
  store.rs                       read / locked update of notvid.json
  notes.rs                       add, edit, move, resolve, delete notes
  session.rs                     "Send to agent" and "Done": end a review round
  retime.rs                      the agent's cuts / inserts / speed changes → time map
  timemap.rs                     map times between two renders
  folder/                        scan the folder: files, new versions, note remapping
  probe.rs                       ffprobe: fps, size, duration
  report/                        what `notvid review` prints (JSON and text)
  time.rs                        timestamps, timecodes, frame numbers

crates/notvid/src/               the program
  main.rs                        parse the command line, run one command
  cli.rs                         the commands and flags (clap)
  commands/                      one file per command: open, review, list, resolve, retime, guide
  server/
    mod.rs                       start the server, RunningServer
    state.rs                     ServerState shared by every request
    routes.rs                    URL → handler
    api.rs                       JSON API handlers
    live.rs                      server-sent events: page updates, agent "waiting" lease
    files.rs                     the video files and the embedded page
    security.rs                  Host/Origin checks
    watcher.rs                   watch the folder for new renders
    server_file.rs               .notvid/server.json (port, pid)
    other_server.rs              talk to a server already running in this folder
```

## Rust you'll meet, with an example from this code

### `Result` and `?`

A function that can fail returns `Result<T>`: either `Ok(value)` or `Err(error)`. We use `anyhow::Result`, so any error type fits.

`?` means "if this is an error, return it from my function now; otherwise give me the value":

```rust
// commands/resolve.rs
let (which_video, _) = store.update(|project| {
    notes::resolve(project, id, message, "agent")?;   // no such note? stop and return the error
    …
})?;                                                  // couldn't lock or save? stop here too
```

`.context("bad snapshot")?` does the same but adds a message to the error, so it says *what* we were doing.

### `Option`

`Option<T>` is a value that may be missing: `Some(value)` or `None`. Rust has no `null`, so a missing value has to be handled.

```rust
let snapshot_png = match &body.snapshot {
    Some(data_url) => Some(decode_data_url(data_url).context("bad snapshot")?),
    None => None,
};
```

Handy forms: `if let Some(x) = maybe { … }`, `maybe.unwrap_or(default)`, and `let Some(x) = maybe else { return … };` (an early return when it's missing).

### `match` and `enum`

An `enum` is a value that is one of several cases, and each case can carry data. `match` handles every case; the compiler complains if you forget one.

`match` can also look at an error and decide what to do. `Store::read` treats a missing `notvid.json` as an empty project, but any other error as a real error:

```rust
match fs::read(&path) {
    Ok(bytes) => serde_json::from_slice(&bytes).with_context(|| format!("can't parse {}", path.display())),
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Project::default()),
    Err(e) => Err(e).with_context(|| format!("can't read {}", path.display())),
}
```

`notes::move_note` matches on two things at once, so a range note can only get a range and a frame note only a time:

```rust
match (note.kind, position) {
    (NoteKind::Range, NewPosition::Range { start, end }) => { … }
    (NoteKind::Frame, NewPosition::Frame { t }) => { … }
    (NoteKind::Video, _) => bail!("a whole-video note has no position"),
    (kind, _) => bail!("a {} note can't take that position", kind.label()),
}
```

### `struct`, `impl` and `derive`

A `struct` holds data; `impl Store { … }` adds functions to it. `&self` means "read it", `&mut self` means "change it".

`#[derive(Debug, Clone, Serialize, Deserialize)]` asks the compiler to write common code for us: printing, copying, and turning into / from JSON (that's how `notvid.json` maps onto `Project`).

### Borrowing: `&` and `&mut`

`&project` lends the value without giving it away; `&mut project` lends it so it can be changed. Only one `&mut` can exist at a time, which is how Rust stops two pieces of code changing the same thing at once. That's why the note functions look like:

```rust
pub fn add_note(project: &mut Project, new: NewNote) -> Result<Note>
```

### Closures

`|project| …` is a small unnamed function. `Store::update` takes one and runs it while the file is locked:

```rust
store.update(|project| notes::resolve(project, id, message, "agent"))?;
```

`impl FnOnce(&mut Project) -> Result<T>` in a signature means "any closure that takes the project, may fail, and runs once". `move |…|` makes the closure take ownership of what it uses, needed when it runs on another thread.

### Generics and `where`

`fn update<T>(…) -> Result<(T, Project)>` works for any return type `T`. A `where` clause lists what the types must support:

```rust
async fn change_project<T, F>(state: &ServerState, change: F) -> ApiResult<T>
where
    T: Send + 'static,                                     // can move to another thread
    F: FnOnce(&mut Project, &Store) -> Result<T> + Send + 'static,
```

`Send` means "safe to move to another thread"; `'static` means "doesn't borrow anything short-lived".

### `async` and `.await`

The server uses tokio. An `async fn` can pause at `.await` while it waits (for the network, a timer), letting other requests run meanwhile. File work is blocking, so `api.rs` runs it with `tokio::task::spawn_blocking` to keep the server responsive.

### Sharing between threads: `Arc` and atomics

`ServerState` is cloned into every request. Its fields are `Arc<…>` ("shared, reference-counted"), so cloning it is cheap and every clone sees the same data. Counters such as `open_pages` are `AtomicUsize`, which can be changed from many threads without a lock.

`CountWhileAlive` in `state.rs` is a small example of the *drop guard* pattern: it adds 1 when created and subtracts 1 when it's dropped (when the page disconnects), so the count can't drift.

### Modules and visibility

`mod store;` in `lib.rs` includes `store.rs`. A folder module (`model/`) has a `mod.rs` that lists its files. `pub` is visible everywhere, `pub(super)` only to the parent module, no keyword only inside the file.

### Attributes you'll see

- `#[cfg(test)] mod tests { … }` – tests that live next to the code; built only by `cargo test`.
- `#[cfg(unix)]` – code only for macOS / Linux (file permissions on `server.json`).
- `#[serde(rename_all = "camelCase")]` – JSON field names in camelCase for the UI.
- `#[allow(clippy::…)]` – turns off one lint, always with a comment saying why.

## Commands

```bash
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
```

```bash
cargo test
```

```bash
cargo clippy --all-targets
```

```bash
cargo run -p notvid -- samples
```

In `ui/`: `npm run dev` (page with hot reload, talks to the server on port 4747), `npx tsc --noEmit` (type check), `npm run build` (the page that gets embedded in the binary).

## The UI (`ui/src/`)

Folders are features, not file types:

```
app/        App, ReviewScreen (wires everything together), TopBar, banners
api/        types matching notvid.json, the HTTP client, useServerState (live updates)
model/      pure functions over notes and frames (no React)
review/     the review logic as hooks: draft, current video, playback, shortcuts, note actions
player/     the video, drawing overlay, tool bar, play bar (volume, speed, skip buttons)
drawing/    shapes: tools, geometry, how a shape is drawn, frame snapshots
composer/   the comment boxes (floating, range, panel) and where they're placed
timeline/   ruler, thumbnails, range bars and their tracks, dragging, zoom and its scroll bar
notes/      the notes list and cards, and editing a note's text
voice/      speaking notes: the browser's speech recognition, the mic button, hold R to talk
videos/     the video list
send/       the "Send to agent" dialog
done/       "Done": the confirm dialog and the finished screen
theme/      System / Light / Dark
shared/     small helpers: formatting, storage, element size, toast, DOM
styles/     CSS split by area; index.css imports them in order
```

Start at `app/ReviewScreen.tsx`: it shows which hook owns which piece of state and which component draws it.
