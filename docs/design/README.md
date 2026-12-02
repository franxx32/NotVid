# NotVid design

The current look is **Neutral**: a gray light theme and a near-black dark theme, like VS Code's defaults, chosen on 2026-12-02. A switch in the top bar picks **System / Light / Dark**; System follows the OS setting.

The layout below came from the **A2 · Retro glass** mockups and still holds. Only the colours changed: the user found the retro palette didn't look good in the real app.

Mockups (A2 colours, layout still current): https://claude.ai/artifact/3p6oosd7dVT91JjrY7RzPD

The source of every screen is in [mockups/](mockups/). These `.dc.html` files render inside the canvas artifact; they need its `support.js` runtime, so they won't open on their own.

## Screens

| # | File | Shows |
|---|---|---|
| 1 | `Main.dc.html` | Review: frame note with drawing, expanding comment field |
| 2 | `RangeResolved.dc.html` | After a re-render: "changed on disk" banner, range note with quick tags, cut marker on the timeline, moved note, Resolved section |
| 3 | `SendToAgent.dc.html` | Send dialog: notes per video, a note for all videos, files written |
| 4 | `Terminal.dc.html` | What the agent sees from `npx notvid review --wait` |
| 5 | `StyleLavenderVertical.dc.html` | 9:16 video in a full-width player |

## Layout rules

These come from review feedback. Keep them when building the real UI.

- **Videos panel:** the videos in the folder sit in a **left sidebar**, never in tabs. Each row has a thumbnail, file name, version, length, format, and a count of open notes (or ✓ when there are none).
- **On the video:**
  - Drawing tools are a **vertical glass strip at the top right of the video**: select, pen, circle, rectangle, arrow, then undo.
  - A **glass play bar** floats at the bottom of the video, with previous/next frame, play, timecode, frame number, and a compact **"Comment…" field** (shortcut C).
  - Clicking that field expands it into a **comment panel** with Frame / Range / Whole video, the text, and Cancel / Comment. Drawn shapes and timeline ranges get their own box right next to them instead.
- **Timeline:** attached directly under the video, in the same card: a ruler (drag to scrub), a thumbnail strip, and range tracks under it. Drag on the strip to comment on a range; drag bars to move or resize them.
- **Notes panel:**
  - The panel sits on the right, with a **Resolved** toggle in its header (not in the top bar).
  - Filters: All, Frame, Range, Video.
  - The panel ends in a **footer** with "N open in M videos", the agent status ("Claude Code is waiting"), and a full-width **Send to agent** button (⌘↵).
- **Top bar:** only the logo, the folder path, and "Autosaved to notvid.json".
- **Vertical video:** the player card stays **full width**, and the 9:16 frame is centred on a blurred fill made from the video's colours. Never shrink the player to the video's shape.
- **Panels:** slightly see-through glass over soft blurred blobs taken from the current video's colours.

## Tokens

The source of truth is `ui/src/styles/` (tokens in `theme.css`).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#EBEBEB` | `#181818` | window background |
| `--surface` | `#F7F7F7` | `#1F1F1F` | panels, comment boxes |
| `--card` | `#FFFFFF` | `#262626` | note cards, inputs |
| `--border` | `#DCDCDC` | `#2F2F2F` | 1px borders |
| `--text` / `--muted` | `#1F1F1F` / `#6B6B6B` | `#D4D4D4` / `#8C8C8C` | text |
| `--accent` | `#005FB8` | `#0078D4` | buttons, selection, playhead, Send |
| `--mark` | `#F5B93F` | same | drawings, frame pins, active tool, frame badge tint |
| `--range` | `#E0704F` | same | range bands, range badge tint |
| `--ok` | `#2E9D55` | `#4EC27A` | "agent is waiting" dot |

- **Controls on the video** (tools, play bar): dark glass in both themes, `rgba(24,24,24,.62)` with blur, so they read on any picture.
- **Type:** Lexend for the UI, DM Mono for timecodes, frame numbers and file names. No display serif.
- **Shape:** 10px panels, 8px cards, 6px buttons and inputs, pills only for chips and the play bar.
- **Drawings:** one highlighter colour (mustard), 6px stroke. The shape being drawn is dashed.

## Drawing and commenting

- After you draw a shape, it stays **selected** (dashed box with a × to remove it) and the tool goes back to **Select**.
- **Drag** a selected shape to move it.
- The **comment box opens right next to the shape**: below it, or above it if there's no room (never over the play bar), or beside it. It follows the shape while you move it.
- Drawing on a playing video pauses on exactly the frame you see.
- **Leaving an unfinished comment:** clicking anywhere else, pressing **Esc**, or playing on drops a drawing or range you haven't written anything for. Once you've typed something, it stays.
- **Delete** removes the selected shape; **Discard** drops the whole drawing.
- **Ranges are made on the timeline itself:** drag across the thumbnail strip (or the empty tracks under it). The comment box opens just above the range, pointing at it. A plain click jumps there; drag the ruler to scrub.
- **Range tracks:** every range note is a bar on tracks under the thumbnail strip, like clips in an editor. Drag a bar to move it, or drag its ends to make it shorter or longer; the video follows the edge you're dragging. The range you're still writing a comment for is a dashed bar you can adjust the same way.
- **Overlaps go on separate tracks, newest on top.** A new range goes on the top track if there's room; if something is already there, a new track is added on top and the others move down. The same happens to a bar you move or stretch over another: it goes on top, and the bar it ran into stays put. Untouched bars never change track. Up to four tracks show before the area scrolls.
- Moving a note saves its new spot for the version on screen and marks it confirmed, so "may have moved" goes away. Resolved notes can't be dragged, and nothing can be dragged while an outdated version is on screen.
- Frame notes are markers on the top edge of the strip; the selected range is tinted on the strip.
- Whole-video notes (and frame notes without a drawing) use the comment box in place of the play bar, via the "Comment…" field or C.

## Sign-in screen and app icon

- A tab opened without the CLI's sign-in link shows only the top bar and one card: "Open NotVid from your terminal", with `npx notvid` in mono. No app behind it.
- App icon (`ui/public/`): a white play triangle in a mustard ring on #1F1F1F. The favicon is the same at 64 px with rounded corners.
- `theme-color` follows the system: #EBEBEB light, #181818 dark.

## Directions we tried and rejected

| Direction | Why it was dropped |
|---|---|
| Dark UI with orange accent | Looked like "AI slop" |
| A · Lavender glass | The layout was liked and kept; the colours were replaced with a more retro palette (A2) |
| B · Swiss grid, C · Instrument panel, E · Proofsheet | Explored, not chosen |
| D · Hard edge (neo-brutalist) | Liked the feel, but too many colours |
| F · Retro deck (D in three colours) | Superseded by A2 |
| A2 recolours: Jazz club (dark), Memphis pop, Kodachrome | Compared; kept the original A2 sand/teal/mustard/terracotta |
| A2 · Retro glass colours | Built and used, then replaced with neutral gray / near-black themes: the colours didn't look good in the real app |
| Multiple drawing colours | It's a highlighter, not real shapes in the video: one colour |
| Send to agent in the top bar | Moved to the Notes footer: it's where you finish, and it doesn't compete with the play bar |
