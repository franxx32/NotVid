# NotVid architecture

Status: 0.1–0.2 built and running; web-only. Last updated 2026-12-02.

NotVid is a video review tool for AI coding agents. An agent renders a video and opens it in NotVid. You watch it and leave notes on frames (with drawings), on time ranges, or on the whole video. The agent then reads the notes, fixes the video, re-renders, and marks the notes fixed.

## Overview

```
 Coding agent (Claude Code, Cursor, Codex…)          You
        │  npx notvid review --wait                    │  watch, draw, comment
        ▼                                              ▼
┌──────────────────────── notvid binary (Rust) ────────────────────────┐
│  CLI + MCP  ──►  notvid-core  ◄──►  Local server  ◄──►  Review UI    │
│  clap, rmcp      notes, retime,     axum on 127.0.0.1    browser tab │
│                  versions, watch    video, API, events   React 19    │
│                         │                                            │
│                   ffmpeg sidecar (probe, preview proxy, frames)      │
└─────────────────────────┼────────────────────────────────────────────┘
                          ▼
            Project folder: videos · notvid.json · .notvid/
```

There is one binary with two ways in:

- **The CLI** works with any agent that can run a shell command.
- **The MCP server** (`notvid mcp`) is for agents that prefer tools.

The review UI is a web page in your own browser; there is no native window (see [web-only](#web-only-for-now)). That also covers SSH and headless machines: forward the port and open the link.

## Review loop

1. **The agent asks for a review.** It renders to a folder and runs `npx notvid review --wait ./out`.
2. **The tab opens.** The binary starts the local server and opens the page in your default browser (also when a server for that folder is already running). A NotVid tab that was already open steps aside: it closes itself, or shows "open in another tab" if the browser won't allow that (`ui/src/app/useOneTab.ts`). The command then blocks.
3. **You leave notes.** Each one is saved to `notvid.json` straight away. A frame note also saves a PNG of the frame with your drawing to `.notvid/snapshots/<id>.png`.
4. **You send.** You click **Send to agent** in the Notes footer. The session is marked submitted, and the command waiting in step 2 prints a summary (text, or `--json`) and exits with code 0. If an agent was waiting, the tab says "This tab closes in 3…" and closes (**Keep open** stops it); the agent's next `review --wait` opens a fresh one. If no agent was waiting, the round is marked `undelivered`, and the next `review --wait` prints it right away. If NotVid isn't running, the dialog waits and sends once it is.
5. **The agent fixes and re-renders.** It reports any cuts with `notvid retime` and marks notes with `notvid resolve <id> "<what changed>"`.
6. **The window updates.** The watcher sees the new file hash and records a new version. Open notes are moved to their new times using the time map. The window updates live and shows the "changed on disk" banner.
7. **You close the loop.** Fixed notes show under **Resolved**, where you can **Reopen** them or click **Looks good**.
8. **You finish.** **Done** (top right) ends the review. If an agent is waiting, its `review --wait` returns with `done: true` ("Review finished"), so it stops asking for rounds. Then NotVid stops (a plain `notvid` run exits too), and the tab closes itself after 3 seconds (**Keep open** stops it; if the browser won't let it close, it says it can be closed). A tab kept open reconnects by itself if NotVid starts again.

## Components

| Part | What it does | Built with |
|---|---|---|
| CLI | `review`, `list`, `resolve`, `retime`, `mcp`, `setup`; text or `--json` output | `clap` |
| MCP server | The same actions as MCP tools, over stdio | `rmcp` |
| notvid-core | Note store, versions, time map, folder watcher, safe writes | `serde`, `notify`, `blake3`, `fd-lock`, `tempfile` |
| Local server | Streams video with HTTP Range (for seeking), JSON API, live updates over server-sent events | `axum`, `tokio` |
| Review UI | The screens in [design/](design/README.md) | Browser tab (installable as an app), React 19 + TypeScript + Vite 8; SVG drawing layer |
| ffmpeg | Reads frame rate and duration; makes a playable proxy when the browser can't play a file | system ffmpeg, or downloaded once by `notvid setup` |

## CLI

```
notvid [dir]                              open the review window, don't wait
notvid review [dir] --wait [--json] [--timeout 1800]   (seconds)
notvid list [--all] [--json]              print open notes (--all: fixed ones too)
notvid resolve <id> "<message>"           mark a note fixed, with what was done
notvid retime <file> --cut 5.00-10.00     report a timing change for the next render
              --insert 12.00:2.50 | --speed 3.00-6.00:1.5
notvid guide                              print the guide for coding agents (docs/agent-guide.md, built in)
```

Planned for 0.3: `notvid mcp` (run as an MCP server over stdio) and `notvid setup` (check or download ffmpeg).

Exit codes for `review --wait`:

| Code | Meaning |
|---|---|
| 0 | Feedback sent |
| 2 | Window closed without sending (planned; today it keeps waiting) |
| 3 | Timed out |

MCP tools (planned):

- `open_review`
- `wait_for_feedback`
- `list_notes`
- `resolve_note`
- `report_retime`

## Data: `notvid.json`

`notvid.json` lives in the reviewed folder, next to the videos. Temporary and generated files go in `.notvid/`:

- `snapshots/`: frame PNGs with drawings
- `previews/`: proxy files ffmpeg made for formats the browser can't play
- `lock`: the write lock

`schema/notvid.schema.json` will be published so agents can validate the file.

```jsonc
{
  "schema": 1,
  "revision": 42,                       // bumped on every write
  "session": { "id": "s_…", "status": "reviewing", "submittedAt": null,
               "message": "Keep the same font and colours across all three." },
  "videos": [{
    "file": "intro.mp4",
    "versions": [
      { "v": 3, "hash": "blake3:…", "duration": 24.0, "fps": 30, "width": 1920, "height": 1080 },
      { "v": 4, "hash": "blake3:…", "duration": 19.0, "fps": 30,
        "timeMap": [ { "old": [0, 5], "new": [0, 5] }, { "old": [10, 24], "new": [5, 19] } ],
        "timeMapSource": "agent" }
    ],
    "notes": [
      { "id": "n3", "kind": "frame", "version": 3, "t": 18.2, "frame": 546,
        "text": "Logo is too close to the edge.",
        "shapes": [ { "type": "rect", "x": 0.06, "y": 0.30, "w": 0.70, "h": 0.21 } ],
        "snapshot": ".notvid/snapshots/n3.png",
        "status": "open",
        "positions": { "4": { "t": 13.2, "frame": 396, "confidence": "agent" } } },
      { "id": "n1", "kind": "range", "version": 3, "start": 5.0, "end": 10.0,
        "text": "Nothing happens here. Cut it.", "status": "fixed",
        "resolution": { "by": "agent", "message": "Cut 5.00–10.00." } }
    ]
  }]
}
```

- **Note kinds:** `frame` (with optional shapes), `range`, `video`.
- **Images and sounds:** an entry has `"media": "image"` or `"audio"` (left out for videos), decided by the file extension (an MP3 with cover art is still a sound). An image's `frame` notes are areas: shapes and a snapshot, no `t`; it has no `range` notes, `duration` and `fps` are 0, and `retime` refuses it. A sound's `frame` notes are moments: `t`, no `frame`, no shapes; `fps`, `width` and `height` are 0. A new render whose picture changed shape (width-to-height ratio off by more than 1%) marks notes `unconfirmed`. The page plays a sound in a hidden `<video>` (so the clock, playback and volume code is shared) and draws its waveform with Web Audio in place of the thumbnails. SVG isn't served: it could run scripts on the page's origin.
- **Statuses:**
  - `open`
  - `fixed`: the agent says it's done
  - `accepted`: you clicked Looks good

  Reopen sets a note back to `open`.
- **Shapes:** `pen`, `circle`, `rect`, `arrow`. Coordinates are 0–1 fractions of the frame, so they work at any resolution. There is one highlighter colour.
- **Positions:** a note keeps the time and version it was written on. Later versions add an entry to `positions` instead of overwriting the original.

## Time remapping

When the agent cuts, inserts or retimes, the notes have to move with the video.

- **The agent reports the change.** It runs `notvid retime` before re-rendering. That writes a pending `timeMap` made of `old → new` segments, and the next new file hash picks it up.
- **Notes are remapped.** Times inside a mapped segment are shifted, and scaled if the speed changed. A note inside a cut is kept and flagged as "removed by cut". The card shows the shift, for example "−5 s · was 00:18.20".
- **If no map is reported but the length changed,** notes keep their old times and are marked **unconfirmed** so you can check them.
- **Later:** automatic matching by perceptual frame hash, to suggest positions when no map was reported.

## Video playback

- **Frame accuracy:** the UI uses `requestVideoFrameCallback` to know which frame is on screen. Where that isn't available, it calculates the frame from `currentTime × fps`. The fps always comes from ffprobe on the original file.
- **What each browser can play:** H.264, VP9 and AV1 play everywhere. HEVC plays in Safari and in Chrome/Edge where the OS has a decoder. ProRes plays only in Safari on macOS.

  If a file fails the playability check, ffmpeg makes an H.264 proxy in `.notvid/previews/`. Notes still refer to the original file's frames.
- **Why video goes through the local server:**
  - seeking (HTTP Range) is reliable;
  - the page and the video share one origin, so drawing a frame to a canvas for the snapshot PNG isn't blocked.

## Live HyperFrames compositions

A HyperFrames project plays in NotVid without a render. It is listed as a third moving-picture kind, `"media": "composition"`, named by its entry page (`index.html`, or `promo/index.html` for a project one folder down). The code: `notvid-core/src/composition.rs` (finding projects, versions, reading length and frame rate), `notvid-core/src/hyperframes.rs` (snapshots), `notvid/src/server/stage.rs` (serving), `ui/src/player/CompositionStage.tsx` and `playable.ts` (playing).

- **Finding them:** a folder whose `index.html` has a `data-composition-id` root is one project. Otherwise each direct subfolder with such an `index.html` is one. Length, size and frame rate come from the root's `data-duration`, `data-width`, `data-height` and `data-fps` (default 30).
- **Versions:** the version hash is BLAKE3 over every file of the project (paths and bytes for source files, path, size and time for media), leaving out hidden folders, `node_modules`, `renders` and `notvid.json`. The watcher watches the folder recursively, so a save anywhere in the project makes a new version and the page reloads the player with `?v=<n>`. `retime` works on the entry as on a video file.
- **Playing:** the page loads HyperFrames' player (`@hyperframes/player`, the `<hyperframes-player>` element, copied into `dist/hyperframes/` at build time and loaded only when a composition is opened). `CompositionPlayable` wraps it in the part of the `<video>` API the page uses (`currentTime`, `play`, `pause`, the events), so the play bar, timeline, keys, speed and drawing work unchanged. Pauses and seeks land on the start of a frame, as a render shows it.
- **The stage:** the composition's HTML and scripts are the agent's code, so they never run on the review page's origin. A second server, the *stage*, on its own random port (so its own origin), serves only the project files, and adds HyperFrames' runtime script to the entry page. It has the same Host and Origin checks as the main server, refuses cross-site fetches, and sends `Content-Security-Policy: frame-ancestors` naming only the review page. Hidden files and `notvid.json` are not served.
- **Snapshots:** a canvas can't read a cross-origin frame, so the browser doesn't draw the snapshot. The note is saved at once. Then `GET /api/frame?file=&t=` runs `hyperframes snapshot --at <t>` (about 3 s; `hyperframes` from `PATH`, else `npx --yes hyperframes`, or `NOTVID_HYPERFRAMES`), the page draws the person's shapes on that PNG, and attaches it to the note with `PATCH /api/notes/<id>`.

## Live Remotion compositions

A Remotion project plays without a render too. Its compositions are React code, so NotVid builds the project and plays the build. The code: `notvid-core/src/remotion/` (`mod.rs`: finding projects, building, versions, stills; `config.js`, `player.mjs`, `compositions.cjs`: the JavaScript it hands to Remotion), `ui/src/player/playable.ts` (`RemotionPlayable`).

- **Finding them:** a folder whose `package.json` depends on `remotion` (the reviewed folder, or one directly inside it). Each composition is an entry named by its id: `Reel`, or `promo/Reel`. Remotion ids never contain a dot, which tells them from files.
- **Building:** `node <project>/node_modules/@remotion/cli/... bundle --config=<NotVid's config>` with the project's own Remotion, into `.notvid/remotion/<project>/<hash>/` (about a second with rspack; the newest three builds are kept). NotVid's config (written to the project's `node_modules/.cache/notvid/`) imports the project's `remotion.config.*` first, so its bundler overrides still apply, then adds two plugins: one records the files the bundler read, the other swaps the Studio UI module that Remotion's page loads in a normal browser for `player.mjs`. The render mode of that page, which `remotion still` drives, is untouched, so one build is both NotVid's player and Remotion's render page. The build's `public/` is a link to the project's, so footage isn't copied. Then `compositions.cjs` asks `@remotion/renderer` for each composition's length, size and frame rate (about 2 s, in headless Chrome).
- **Versions:** the hash covers the files the bundler read (outside `node_modules`, even outside the reviewed folder), `public/`, `package.json` and the config. A cheap stamp (sizes, newest time) of the same files decides whether to hash at all. The watcher also watches the folders of read files that are outside the reviewed folder. Builds run before the notes lock is taken (`prepare_folder`), so the page stays responsive. A failed build keeps the last good one and shows its error (`buildErrors` in `/api/state`).
- **Playing:** the stage serves builds at `/__notvid/remotion/<project>/<build>/`, and `/api/state` gives each composition's page (`players`). The page shows it in an `<iframe>`; `player.mjs` plays it with `@remotion/player` (props resolved with `calculateMetadata()`), and the two talk by `postMessage`: play, pause, seek, rate, volume in; the frame on screen and play state out. `RemotionPlayable` turns that into the `<video>` API the page uses.
- **Snapshots:** `GET /api/frame` runs `remotion still <build> <id> --frame=<n>` (about 2 s).
- **Tested with** Remotion 4.0.540. The swap depends on how Remotion 4 loads its Studio; if a future version changes that, the page shows Remotion's read-only Studio instead of NotVid's player, and the player never reports ready.

## Local server security

Any web page you visit can send requests to `127.0.0.1`, so listening only on 127.0.0.1 isn't enough. The server (`crates/notvid/src/server/security.rs`, `guard`) adds two checks:

- **Host check:** it only answers requests whose `Host` is `127.0.0.1`, `localhost` or `[::1]` on its own port. A DNS-rebinding page arrives with its own host name and gets 403.
- **Origin check:** a request that carries an `Origin` from another site gets 403.

There is no sign-in token: NotVid is a local tool, and the plain address `http://127.0.0.1:<port>/` works in any tab on this machine. (Versions up to 0.1.4 needed an `/auth?token=…` link; that path now just redirects to `/`, so old bookmarks keep working.) Other programs running as you on the same machine can reach the server, which is accepted: they can read the folder anyway.

The port lives in `.notvid/server.json` and survives restarts.

The port is the one this folder used last, else 4747, else a random free one. A stable address keeps the saved theme and the installed app working.

## Web-only (for now)

NotVid runs in the browser you already have. There is no Tauri or Electron window.

- **Why:**
  - It's one less thing to build, sign and ship per platform.
  - Chrome and Safari play more codecs than the system webviews do (WebKitGTK depends on GStreamer plugins; WebView2 lacks HEVC by default).
  - It works the same over SSH.
- **App feel:** the page has a web app manifest and icons (`ui/public/`). In Chrome or Edge, **Install NotVid** in the address bar gives it its own window and Dock/taskbar icon. In Safari, use File → Add to Dock.
- **What a native window would add later:** a single window reused by every run, If that becomes worth it, a Tauri shell can load the same server URL without changing the UI.

## Safe writes

The app and the agent can write `notvid.json` at the same time. To keep it safe:

- **Lock:** take a file lock on `.notvid/lock` (`fd-lock`).
- **Write:** write a temporary file, then rename it over `notvid.json`, so a half-written file is never seen.
- **Detect conflicts:** every write bumps `revision`. If the file changed since it was read, re-read it and merge per note `id`.
- **Watch:** the watcher (`notify` + debouncer) ignores the app's own writes.

## Stack and versions (checked 2026-12-02)

| Tool | Version | Notes |
|---|---|---|
| Rust | 1.100 stable, edition 2024 | 1.101 due 2026-12-24 |
| React | 19.3 | |
| Vite | 8 | Build needs Node 20.19+ or 22.12+ |
| TypeScript | latest stable | check at setup |
| rmcp | 3.6.0 | confirm on crates.io |
| axum, tokio, clap, serde, notify, blake3 | latest stable | confirm on crates.io at setup |
| FFmpeg | 9.0 (8.x fine) | only probe + H.264 encode needed |
| Tests | `cargo test`, Vitest, Playwright | |

## Distribution

- **npm:** the `notvid` package is a small Node launcher (`npm/notvid/bin/notvid.js`). It has optionalDependencies on five platform packages: `notvid-darwin-arm64`, `notvid-darwin-x64`, `notvid-linux-x64`, `notvid-linux-arm64`, `notvid-win32-x64`. There is no `notvid-win32-arm64`: npm's spam filter blocks that name, so `notvid-win32-x64` declares both x64 and arm64 and Windows on ARM runs it through its x64 emulation. Each one declares its `os` and `cpu`, so npm installs only the matching binary, and `npx notvid` needs no Rust. This is the esbuild/Biome pattern. The launcher runs the binary in the same terminal and passes its exit code on.
- **Linux builds are static (musl),** so one binary runs on any distro.
- **Releases:** pushing a tag `vX.Y.Z` that matches `Cargo.toml` runs `.github/workflows/release.yml`. It builds the page once (it is embedded in the binary), builds the five binaries, attaches `.tar.gz` / `.zip` archives to a GitHub Release, and publishes the npm packages through npm Trusted Publishing (no token). `scripts/build-npm.mjs` makes the packages; the version always comes from `Cargo.toml`.
- **Size:** about 3 MB per binary (release profile: LTO, one codegen unit, stripped); 1.6 MB as an npm download.
- **Not bundled:** ffmpeg (size and licensing). `ffprobe` is found on `PATH`, in the usual Homebrew/system folders, or through `NOTVID_FFPROBE`.
- **Later:** `cargo install` (needs the page built inside the crate first), a Homebrew tap.

## Repo layout

```
crates/notvid-core/     the rules: data model, store, notes, time map, folder sync, report (no HTTP, no CLI)
crates/notvid/          the binary: CLI commands, local web server (embeds ui/dist)
ui/src/                 React app, one folder per feature (player, timeline, composer, notes…)
scripts/                make-samples.sh (dev-only test videos)
samples/                test videos for development
docs/                   this folder
```

`npm/notvid/` holds the `npx notvid` launcher; `scripts/build-npm.mjs` makes the npm packages. Later: `schema/` (notvid.schema.json). File by file, with where to start reading: [reading-the-code.md](reading-the-code.md).

## Roadmap

| Version | Scope |
|---|---|
| 0.1 | Open a folder, play MP4/MOV, frame/range/video notes, drawing, `notvid.json`, `review --wait`, `resolve` |
| 0.2 | Versions, `retime` and time map, the "changed on disk" banner, Resolved section with Reopen and Looks good |
| 0.3 | MCP server, ffmpeg proxy for unplayable formats |
| 0.4 | ~~npm packages for all platforms, CI releases~~ done early, in 0.1 |
| Next | Live HyperFrames and Remotion compositions, no render (see [HyperFrames](#live-hyperframes-compositions), [Remotion](#live-remotion-compositions)) |
| Later | Maybe a Tauri window (see [web-only](#web-only-for-now)); frame matching without a time map; links back to composition source |

## Open questions

- Should NotVid ship on macOS first and add Windows and Linux after 0.1?
- Should a note on a file that was deleted or renamed be kept or archived?
- Should "Looks good" on every note auto-close the session for that video?
- Session history: keep past rounds in `notvid.json`, or move them to `.notvid/history/`?
