# Problems NotVid solves

This is a log of the product and business problems we've worked through, with the answer we chose for each. Add new ones at the bottom, with the date.

## Who it's for

People who make videos with AI coding agents. That means HyperFrames, Remotion, ffmpeg scripts, or anything else that renders to a video file, driven by Claude Code, Cursor, Codex or any other agent. They need to give the agent precise visual feedback, and get the fixes back, without leaving their workflow.

## The core problem

An agent can make a video, but it can't watch it the way you do. Today, feedback goes back as chat text like "the logo at about 18 seconds is too close to the edge". That's slow to write, vague about time and place, and easy for the agent to get wrong. Every round costs a re-render.

## Problems and answers

| # | Problem | What we chose | Where |
|---|---|---|---|
| 1 | Describing a visual problem in words is slow and vague | Notes on the exact frame, with drawings: pen, circle, rectangle, arrow. A PNG snapshot with the drawing is saved, so a multimodal agent can see it | Frame notes, `.notvid/snapshots/` |
| 2 | Feedback in chat loses the timing | Every note keeps its exact time and frame, or a start–end range, or "whole video" | `notvid.json` note kinds |
| 3 | The agent doesn't know when you're done reviewing | `notvid review --wait` blocks until you press **Send to agent**, then prints the notes | CLI, Notes footer |
| 4 | Each agent has its own way to integrate | A plain CLI that any agent can run, plus an MCP server for agents that prefer tools | `notvid` CLI, `notvid mcp` |
| 5 | Every video framework renders differently | NotVid only looks at the rendered files in a folder, so it doesn't care how they were made | Folder-based workflow |
| 6 | Installing tools is friction | `npx notvid` downloads a single prebuilt binary; no Rust or extra setup | npm platform packages |
| 7 | After the agent cuts or retimes, notes point at the wrong moment | Each render is a new version. The agent reports timing changes with `notvid retime`, and notes move using the time map. Unreported changes mark notes "unconfirmed" | Versions, time map |
| 8 | Fixed notes clutter the list, but you still want to check them | Statuses: open, fixed, accepted. Resolved notes are hidden behind a toggle, with **Reopen** and **Looks good** | Notes panel |
| 9 | The agent often makes several variants at once | One session holds many videos, each with its own notes; one Send covers all of them | Videos sidebar |
| 10 | Some formats don't play in the app's browser engine (HEVC on Windows, ProRes on Linux…) | ffmpeg makes an H.264 preview copy; notes still refer to the original frames | `.notvid/previews/` |
| 11 | Vertical videos (Reels, Shorts, TikTok) need review too | The player stays full width with the 9:16 frame centred; a platform safe-area overlay | Vertical layout |
| 12 | The app and the agent might write the notes file at the same time | File lock, write-then-rename, revision counter, merge by note id | `notvid-core` safe writes |
| 13 | The look felt generic ("AI slop" orange on black) | Plain gray / near-black themes like VS Code, with one highlighter colour for drawings (the retro A2 colours came first and were dropped) | [design/](design/README.md) |
| 14 | Some people work over SSH or without a desktop window | NotVid is a web page in your own browser, so forwarding the port is enough | Local server |
| 15 | The reviewer already has NotVid open, then the agent runs `review --wait` in another terminal: the window can't tell an agent is waiting | The second process reuses the running server and holds `GET /api/agent` open while it waits; the window shows "Agent is waiting" while that connection lives | `/api/agent` lease |
| 16 | A re-render replaces the file, so the old version can't be played any more | The window switches to the new version by itself and says how many notes moved. If you're mid-comment it waits and offers **Reload** instead | "changed on disk" banner |
| 17 | Every `notvid` run opens a new tab, so tabs pile up; each holds connections open, and with 4–5 of them the newest video stalls (Chrome allows 6 connections to one address) | The server keeps its port in `.notvid/server.json`, so a tab that is still open reconnects. The newest tab wins: it tells the others over a `BroadcastChannel`, and they close themselves (or, if the browser won't let them, show "open in another tab" and let go of their connections). A tab with an unsaved note stays, paused, until the note is sent or dropped | `ui/src/app/useOneTab.ts` |
| 18 | Any website you visit can send requests to 127.0.0.1, and a DNS-rebinding page can even read the answers, so it could read your videos and notes | The server only answers to its own `Host`, and refuses other sites' `Origin`. (A sign-in token was dropped on 2026-12-06: it got in the way and the tool is local) | [Local server security](architecture.md#local-server-security) |
| 19 | A browser tab doesn't feel like an app | A web app manifest and icons, so Chrome/Edge can install NotVid as its own window | `ui/public/manifest.webmanifest` |
| 20 | Feedback gets lost when NotVid isn't running, or no agent is waiting, at the moment you press **Send to agent** (an agent's `review --wait` hits its time limit and is started again) | The dialog keeps trying and sends once NotVid is back, never twice. A round sent with no agent waiting is marked `undelivered`, and the next `review --wait` prints it right away. If the server an agent shares goes away, its `review --wait` starts one itself on the same port | `session.rs`, `review.rs`, `SendDialog.tsx` |
| 21 | The timeline sometimes had no pictures: after a re-render of the same length, or after one failed load of the video | The frame grabber keeps the list of frames the timeline wants when the video changes, and loads the video again after a failure | `ui/src/timeline/useThumbnails.ts` |

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-02 | Rust core, React UI (Tauri 2 planned at first; see below) | Small single binary, and the user wants to learn Rust. React because agents write it reliably |
| 2026-12-02 | One binary, CLI first, MCP second | Works with every agent today; MCP adds tool-style access |
| 2026-12-02 | Notes live in `notvid.json` in the reviewed folder | Same idea as Remotion: run it from a folder, results stay with the videos, easy for agents to read |
| 2026-12-02 | Time map reported by the agent, with an "unconfirmed" fallback | The agent knows exactly what it cut; guessing from pixels comes later |
| 2026-12-02 | ffmpeg not bundled | Download size and licensing; use the system copy or download it once |
| 2026-12-02 | A2 · Retro glass chosen; Send to agent lives in the Notes footer | See [design/](design/README.md) |
| 2026-12-02 | Neutral gray / near-black themes with a System / Light / Dark switch replace the A2 colours; the A2 layout stays | The retro colours didn't look good in the real app |
| 2026-12-02 | The comment box opens next to a drawn shape, which stays selected and can be moved | You write the comment where you're looking, not at the bottom of the video |
| 2026-12-02 | Browser mode first, Tauri window next | The same UI and server work in a browser; the Tauri shell only adds a native window |
| 2026-12-02 | Web-only; a Tauri window is "maybe later". Replaces the row above | The browser plays more codecs than system webviews, it's less to build and ship, and it works over SSH. The local server got Host/Origin checks (and, until 2026-12-06, a sign-in token), and the page can be installed as an app |
| 2026-12-02 | Code split by job: `notvid-core` holds all rules; CLI commands and HTTP handlers stay thin; the UI is in feature folders with logic in hooks | Each rule lives in one place, files are small enough to read, and the Rust is easy to follow for someone learning it |
| 2026-12-02 | npm platform packages are unscoped (`notvid-darwin-arm64`…) instead of `@notvid/…`; Linux binaries are static musl | No npm organisation to create; one Linux binary for every distro |
| 2026-12-03 | No `notvid-win32-arm64` package; `notvid-win32-x64` installs on ARM Windows too | npm's spam filter blocks that name, even after sign-in; Windows 11 on ARM runs x64 programs |
| 2026-12-17 | The newest NotVid tab takes over and older ones close themselves | Browsers can't bring another tab to the front, so "go to the open tab" isn't possible; a new tab comes to the front by itself. Old tabs held connections, and with several open the newest video wouldn't play |
| 2026-12-17 | After **Send to agent** (when an agent is waiting) and after **Done**, the tab counts down 3 seconds and closes itself, with **Keep open** | The agent opens a new tab with its next render, so the old one only piles up. With no agent waiting, Send leaves the tab open: it shows the command to run |
