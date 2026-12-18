# NotVid

Review AI-made videos (and images and sounds) and send frame-accurate notes back to your coding agent.

https://github.com/user-attachments/assets/6bc90478-4a91-4663-8945-e7f719fcb0bd

An agent renders a video (HyperFrames, Remotion, ffmpeg…) and opens it in NotVid. You watch it in your browser and leave notes:

- on a **frame**, with arrows, boxes and circles drawn on the picture,
- on a **time range**, dragged on the timeline,
- on the **whole video**.

**HyperFrames and Remotion projects need no render.** Open a project folder (or a folder of them) and NotVid plays the composition live: a HyperFrames one with HyperFrames' own player, straight from its HTML; a Remotion one with `@remotion/player`, from a quick build made with the project's own Remotion. Every saved edit shows up as a new version in a few seconds, and frame notes still get an exact snapshot, drawn by `hyperframes snapshot` or `remotion still`. Render the MP4 once, at the end.

Images and sounds work too. Put PNG, JPEG, WebP, GIF, AVIF or BMP images next to the videos and draw on them to point at an area. Put MP3, WAV, OGG, Opus, M4A, AAC or FLAC sounds there and leave notes on a moment or a stretch of the waveform.

To jump around, use the **−10 −5 −3 −1** and **+1 +3 +5 +10** buttons just above the play bar (seconds back and forward). To watch a long video again quickly, change the speed with the **1×** button on the play bar (0.25× to 2.5×), or with **Shift+<** and **Shift+>**. To pick a range precisely, zoom the timeline with **−** / **+** under it (or pinch, or ⌘/Ctrl + scroll) and drag the bar beside them to move along the video; **0** shows the whole video again.

You can also speak a note: hold **R** (or click the mic in a comment box) and talk. Hold R while the video plays and the note covers the part you talked over. This uses the browser's speech recognition, so it works in Chrome, Edge and Safari but not Firefox; Chrome sends the audio to Google to turn it into text.

You press **Send to agent**. The agent reads the notes from the terminal, fixes the video, re-renders, and marks each note fixed. When it re-renders, NotVid notices the new file, shows the new version, and moves every note to the right moment, even if the agent cut or sped up parts of the video.

Notes are saved in `notvid.json` next to your videos, so they're easy for agents (and people) to read.

> Status: early (0.1).

## Install

```bash
npx notvid
```

That's all: npm downloads the right binary for your computer (macOS, Linux or Windows; arm64 or x64), so you don't need Rust. You need [Node.js](https://nodejs.org) 18 or newer, and `ffprobe` (part of [ffmpeg](https://ffmpeg.org)) on your `PATH`. Without ffprobe, NotVid can't read frame rates and sizes.

Or download a binary from [Releases](https://github.com/franxx32/NotVid/releases).

## Build from source

You need [Rust](https://rustup.rs) (stable) and Node.js 22 or newer. The review page is built first, because it is embedded in the binary:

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

For coding agents (Claude Code, Codex, Cursor…): the full instructions are in **[docs/agent-guide.md](docs/agent-guide.md)**, and `npx notvid guide` prints the same guide. For Claude Code there's a ready-made skill in [skills/notvid/](skills/notvid/SKILL.md): copy that folder into `~/.claude/skills/`.

The commands:

| Command | What it does |
|---|---|
| `notvid review --wait [--json] [--timeout SECONDS]` | Open the review and wait until you press Send to agent (or Done), then print the notes. Exit code 0 = sent, 3 = timed out |
| `notvid list [--all] [--json]` | Print the open notes (`--all` includes fixed ones) |
| `notvid resolve <id> "<what changed>"` | Mark a note fixed |
| `notvid retime <file> --cut 5.00-10.00` | Before re-rendering, say what timing changed (`--cut`, `--insert AT:LENGTH`, `--speed START-END:FACTOR`), so notes land on the right moment |

Run `notvid --help` for everything. Agents should never run plain `notvid` (it keeps running until Ctrl-C or until you press **Done** on the page); `review --wait` returns when the notes arrive.

When you've finished reviewing, press **Done** at the top right. It tells a waiting agent the review is over and stops NotVid.

## Develop

```bash
./scripts/make-samples.sh
```

Makes test files in `samples/` (needs ffmpeg): two videos with the frame number burned in, three images (PNG, JPEG, WebP) and three sounds (MP3, WAV, OGG).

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

## Release

Set the version in `Cargo.toml`, commit, then push a matching tag:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

GitHub Actions builds binaries for five platforms (Windows on ARM uses the x64 one), makes a GitHub Release with them, and publishes `notvid` to npm. npm trusts the workflow through [Trusted Publishing](https://docs.npmjs.com/trusted-publishers), so there's no npm token to keep: each package (`notvid` and every `notvid-<platform>`) has a trusted publisher on npmjs.com set to GitHub Actions, `franxx32` / `NotVid`, workflow `release.yml`, with "Allow npm publish" ticked. A new platform package has to be published once by hand before it can get one.

## Docs

- [docs/agent-guide.md](docs/agent-guide.md): for coding agents: install, the review loop, reading notes, rules
- [docs/reading-the-code.md](docs/reading-the-code.md): how the code is organised and where to start reading, with the Rust idioms explained
- [docs/architecture.md](docs/architecture.md): how it works: review loop, CLI, `notvid.json`, time remapping, security
- [docs/problems.md](docs/problems.md): who it's for, and the decisions log
- [docs/design/](docs/design/README.md): the look and the interaction rules

## License

[MIT](LICENSE)
