# NotVid

Review AI-made videos and send frame-accurate notes back to your coding agent.

An agent renders a video (HyperFrames, Remotion, ffmpeg…) and opens it in NotVid. You watch it in your browser and leave notes:

- on a **frame**, with arrows, boxes and circles drawn on the picture,
- on a **time range**, dragged on the timeline,
- on the **whole video**.

You press **Send to agent**. The agent reads the notes from the terminal, fixes the video, re-renders, and marks each note fixed. When it re-renders, NotVid notices the new file, shows the new version, and moves every note to the right moment, even if the agent cut or sped up parts of the video.

Notes are saved in `notvid.json` next to your videos, so they're easy for agents (and people) to read.

> Status: early (0.1). Built from source for now; npm packages are planned.

## Build

You need [Rust](https://rustup.rs) (stable), [Node.js](https://nodejs.org) 22 or newer, and `ffprobe` (part of [ffmpeg](https://ffmpeg.org)) on your `PATH`.

The review page is built first, because it is embedded in the binary:

```bash
cd ui && npm ci && npm run build && cd ..
```

```bash
cargo build --release
```

The program is `target/release/notvid`.

## Use

Open the folder with your videos:

```bash
notvid path/to/videos
```

It prints a link and opens it in your browser. The page only works from that link, so other websites can't read your videos or notes.

For agents:

| Command | What it does |
|---|---|
| `notvid review --wait [--json] [--timeout SECONDS]` | Open the review and wait until you press Send to agent, then print the notes. Exit code 0 = sent, 3 = timed out |
| `notvid list [--all] [--json]` | Print the open notes (`--all` includes fixed ones) |
| `notvid resolve <id> "<what changed>"` | Mark a note fixed |
| `notvid retime <file> --cut 5.00-10.00` | Before re-rendering, say what timing changed (`--cut`, `--insert AT:LENGTH`, `--speed START-END:FACTOR`), so notes land on the right moment |

Run `notvid --help` for everything.

## Develop

```bash
./scripts/make-samples.sh
```

Makes two test videos in `samples/` with the frame number burned in (needs ffmpeg).

```bash
cargo run -p notvid -- samples --port 4747 --no-open
```

Starts the server on the sample videos. In another terminal, run the page with hot reload:

```bash
cd ui && npm run dev
```

Checks (CI runs the same):

```bash
cargo fmt --all --check && cargo clippy --all-targets -- -D warnings && cargo test
```

```bash
cd ui && npm run typecheck
```

## Docs

- [docs/reading-the-code.md](docs/reading-the-code.md): how the code is organised and where to start reading, with the Rust idioms explained
- [docs/architecture.md](docs/architecture.md): how it works: review loop, CLI, `notvid.json`, time remapping, security
- [docs/problems.md](docs/problems.md): who it's for, and the decisions log
- [docs/design/](docs/design/README.md): the look and the interaction rules

## License

[MIT](LICENSE)
