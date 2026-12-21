# NotVid guide for coding agents

You made a video (with HyperFrames, Remotion, ffmpeg, or anything else). NotVid lets a person watch it and leave notes on exact frames, time ranges, or the whole video. You read the notes, fix the video, re-render, and mark each note fixed.

It works the same way for **images** (PNG, JPEG, WebP, GIF, AVIF, BMP: notes on an area of the picture) and **sounds** (MP3, WAV, OGG, Opus, M4A, AAC, FLAC: notes on a moment or a time range). See [Images and sounds](#images-and-sounds).

**HyperFrames and Remotion projects need no render at all.** NotVid plays the composition live, straight from the project, and each saved edit is a new version. See [Live compositions (no render)](#live-compositions-no-render).

This guide is also built into the program: `npx notvid guide` prints it.

## Install

Nothing to install beyond Node.js 18+. Run it with `npx`:

```bash
npx notvid --version
```

`ffprobe` (part of ffmpeg) must be on `PATH`; NotVid uses it to read frame rates and lengths. Check with `ffprobe -version`. If it's missing, ask the person to install ffmpeg (`brew install ffmpeg`, `sudo apt install ffmpeg`, `winget install ffmpeg`), or set `NOTVID_FFPROBE=/path/to/ffprobe`.

To pin a version in a project: `npm install --save-dev notvid`, then use `npx notvid` as usual.

## The loop

```
1. render the video into a folder
2. npx notvid review <folder> --wait      ← opens the browser, blocks until the person clicks "Send to agent" or "Done"
3. read the notes it prints
4. if you'll cut / insert / change speed:  npx notvid retime <file> --cut START-END   (before re-rendering)
5. fix and re-render to the SAME file name
6. npx notvid resolve <id> "<what you changed>"   for each note you fixed
7. go to 2 for the next round, until the person clicks "Done"
```

Run every command from the folder with the videos, or pass the folder (`review`/`list` take it as an argument; `resolve` takes `--dir`; `retime` takes a path to the file).

## 1. Ask for a review

```bash
npx notvid review ./out --wait --timeout 540
```

- Opens the review page in the person's browser and waits. It prints the notes and exits when they click **Send to agent**, or **Done** when they're finished (see "When the person is done").
- **Never run plain `npx notvid` yourself:** it keeps the server running until Ctrl-C (or the person clicks Done), so your command would never finish. `review --wait` starts the server, waits, and stops it.
- Exit codes: `0` notes sent or review finished (printed on stdout), `3` timed out. On `3`, run the same command again to keep waiting. Nothing is lost: notes are saved as the person writes them. While you're not waiting, the page says NotVid stopped, and it reconnects by itself when you run `review` again (it doesn't open a second tab).
- If the person clicked **Send to agent** while you weren't waiting, `review --wait` prints those notes and exits right away, without opening the page.
- People take minutes to review. If your tool calls have a time limit, set `--timeout` a little under it (e.g. `540` for a 10-minute limit) and repeat on exit code 3, or run the command in the background and wait for it.
- Add `--json` for machine-readable output (below). Add `--no-open` to not open a browser (e.g. on a remote machine); the command prints the address (`http://127.0.0.1:<port>/`) for the person to open.
- Tell the person what you're doing, e.g. "I've opened the video in NotVid. Leave notes and click Send to agent when you're done."

## 2. Read the notes

Text output (the default):

```
✓ Feedback received — 3 open notes in 1 video

  Note for all files: Keep the colours, only fix what I marked.

  intro.mp4 (v3, 23.00 s)
    n2   range  00:02.94–00:09.75    Too slow
    n4   frame  00:01.33 f40         Logo should be smaller
                                     ↳ .notvid/snapshots/n4.png · circle
    n6   video  whole video          Music is too loud
```

- `n4`: the note id. You need it for `resolve`.
- **frame** notes point at one frame: time in seconds and the frame number (`f40`, counted from 0). **range** notes cover start–end. **video** notes are about the whole video.
- Times are on the **current** render (`v3` here), even if the note was written on an older one.
- `↳ .notvid/snapshots/n4.png` is a PNG of that frame with the person's drawing on it (circles, boxes, arrows, pen). **Look at it**: the drawing shows what the note means ("this", "here"). The path is relative to the videos folder.
- "Note for all files" is a general instruction from the person; apply it everywhere.
- `(position unconfirmed)`: the video's length changed without a `retime`, so the note may point at the wrong moment now. Check it. `(this moment was cut)`: the part the note was on no longer exists.

JSON output (`--json`):

```json
{
  "round": 1,
  "done": false,
  "message": "Keep the colours, only fix what I marked.",
  "open": 3,
  "videos": [
    {
      "file": "intro.mp4", "version": 3, "duration": 23.003, "fps": 30.0,
      "notes": [
        { "id": "n2", "kind": "range", "start": 2.944, "end": 9.745, "text": "Too slow", "status": "open" },
        { "id": "n4", "kind": "frame", "t": 1.333, "frame": 40, "text": "Logo should be smaller",
          "shapes": ["circle"], "snapshot": ".notvid/snapshots/n4.png", "status": "open" },
        { "id": "n6", "kind": "video", "text": "Music is too loud", "status": "open" }
      ]
    }
  ]
}
```

Optional fields are left out when empty. `confidence` may appear: `same` (length unchanged), `agent` (moved by your `retime`), `unconfirmed`, or `removed`.

Any time later, `npx notvid list` prints the open notes again (`--all` includes fixed ones, `--json` for JSON). The full data is in `notvid.json` in the folder; read it, but **don't edit it by hand**: use the commands, which lock the file and keep it valid.

## Images and sounds

The folder can hold images and sounds next to videos. Each shows up with `"media": "image"` or `"media": "audio"` in `--json` and in `notvid.json` (videos leave `media` out). Notes keep the same three kinds, so the JSON reads the same, but they mean slightly different things:

| Kind | Video | Image | Sound |
|---|---|---|---|
| `frame` | one frame: `t` + `frame`, drawings | an **area** of the picture: drawings and snapshot, no `t` | a **moment**: `t` only (no `frame`, no drawings) |
| `range` | `start`–`end` | (none) | `start`–`end` |
| `video` | the whole video | the whole image | the whole sound |

The text output uses those words:

```
  poster.png (image, v1, 1200×800)
    n7   area   on the picture       Title is cut off
                                     ↳ .notvid/snapshots/n7.png · rect

  voice.mp3 (audio, v2, 41.20 s)
    n8   moment 00:12.34             Mouth click
    n9   range  00:20.00–00:24.50    Music too loud under the voice
    n10  whole  whole sound          Normalise to -16 LUFS
```

- For an image, `fps` and `duration` are `0`; `width` and `height` are its size. Always **look at the snapshot** of an area note: the drawing is the only "where".
- For a sound, `fps`, `width` and `height` are `0`. Times are seconds, to the hundredth.
- `retime` works for sounds the same way as for videos. Images have no timing: `retime` refuses them.
- If you crop an image or change its width-to-height ratio, its area notes are marked `(position unconfirmed)`, since the drawings may no longer sit on the same thing. Resizing without changing the ratio is fine.
- SVG files aren't reviewed (a browser can run scripts inside an SVG). Export a PNG to review it.

## Live compositions (no render)

HyperFrames and Remotion projects are reviewed **live**: NotVid plays the composition from the project, so you don't render an MP4 for the review. Each one is listed with `"media": "composition"` in `--json`. Notes are a video's: `frame` (time, frame number, drawings and a snapshot), `range` and `video`.

### HyperFrames

A HyperFrames project (a folder whose `index.html` has a root element with `data-composition-id`) is reviewed **live**: NotVid plays it with HyperFrames' own player, so you don't render an MP4 for the review. Point `review` at the project, or at a folder that holds projects:

```bash
npx notvid review ./my-video --wait      # the project itself: its entry is index.html
npx notvid review ./videos --wait        # projects in folders inside it: promo/index.html, intro/index.html
```

- The composition is listed by its page, e.g. `promo/index.html`, with `"media": "composition"` in `--json`. In text it reads `promo/index.html (HyperFrames composition, live, v2, 12.00 s)`.
- Frame numbers count at the root's `data-fps`, else 30.
- **Each save is a new version.** NotVid watches the project's files (HTML, CSS, scripts, assets; not hidden folders, `node_modules` or `renders/`). The page reloads the composition by itself. Don't render to show a fix.
- The snapshot of a frame note is drawn by HyperFrames (`hyperframes snapshot`) a few seconds after the note is saved, so it shows what a render would. NotVid runs `hyperframes` from `PATH`, else `npx --yes hyperframes`; set `NOTVID_HYPERFRAMES=/path/to/hyperframes` to choose. If the person sends within those seconds, a note can come without its snapshot: run `npx notvid list` again a moment later.
- **Timing changes:** run `retime` *before you save* the change, with the entry as the file: `npx notvid retime promo/index.html --cut 5.00-10.00` (from the folder you reviewed). Saving is the new version that uses it up.
- Render the final MP4 when the person is happy, as usual (`npx hyperframes render`).

### Remotion

A Remotion project (a folder whose `package.json` depends on `remotion`, with its packages installed) is built by NotVid with the project's own Remotion (`remotion bundle`, a second or two) and played with `@remotion/player`. Point `review` at the project, or at a folder that holds projects:

```bash
npx notvid review ./my-video --wait      # the project itself: compositions are listed by id, e.g. Reel
npx notvid review ./videos --wait        # projects in folders inside it: promo/Reel, promo/Reel-Square
```

- **Every composition** in the project is listed, by its id: `Reel`, or `promo/Reel` for a project one folder down. In text it reads `Reel (Remotion composition, live, v2, 158.73 s)`. Length, size and frame rate are Remotion's own, after `calculateMetadata()`, with the default props.
- **Each save is a new version.** NotVid rebuilds when a file the build read changes (your code, imported JSON and images, even outside the project folder), or `public/`, `package.json` or `remotion.config.*`. The page reloads by itself. Don't render to show a fix.
- **If a save doesn't build** (a syntax error), the page says so and keeps showing the last build that worked. Fix it and save again.
- The snapshot of a frame note is drawn by `remotion still` from the same build a few seconds after the note is saved, so it shows exactly what a render would.
- **Timing changes:** run `retime` *before you save* the change, with the composition as the file: `npx notvid retime Reel --cut 5.00-10.00`, or `npx notvid retime promo/Reel …` from the folder above. Saving is the new version that uses it up.
- NotVid writes its build helpers into the project's `node_modules/.cache/notvid/` and its builds into `.notvid/remotion/` of the reviewed folder. Neither needs committing.
- Render the final MP4 when the person is happy, as usual (`npx remotion render`).

## 3. Report timing changes (only if timing changes)

If your fix cuts, inserts, or speeds up part of the video, say so **before** re-rendering. NotVid then moves every note to the same moment in the new render. Without this, notes keep their old times and get marked "position unconfirmed".

```bash
npx notvid retime out/intro.mp4 --cut 5.00-10.00        # removed 5 s–10 s
npx notvid retime out/intro.mp4 --insert 12.00:2.50     # added 2.5 s at 12 s
npx notvid retime out/intro.mp4 --speed 3.00-6.00:1.5   # played 3 s–6 s at 1.5× speed
```

- Times are in seconds on the current render.
- Several changes: run `retime` once per change, in the order you make them. Each call's times are on the video *as it is after the previous calls*.
- The changes apply to the next render of that file, then they're used up.
- Changes that keep the length the same (recolouring, moving a logo, fixing audio) need no `retime`.

## 4. Re-render

Write the new render to the **same file name** in the same folder. NotVid notices the file changed, stores it as a new version (`v4`), and moves the notes onto it. Don't rename it (`intro-v2.mp4` would be a different video with no notes).

## 5. Mark notes fixed

```bash
npx notvid resolve n4 "Made the logo 30% smaller and moved it to the top left"
```

- One call per note. The message is shown to the person on the note, so say concretely what you changed.
- Resolve only what you actually fixed. If you can't or won't fix a note, leave it open and tell the person why in your reply.
- The person can reopen a note or mark it "looks good" (`accepted`).

Then ask for the next round with `review --wait` again. Stop when the person clicks **Done**, sends a round with no open notes, or says it's done.

## When the person is done

The person clicks **Done** (top right of the page) when they're finished. `review --wait` then exits with code `0` and prints:

```
✓ Review finished — the reviewer clicked Done. Don't ask for another review.
```

With `--json`, the report has `"done": true`. Stop the loop: don't run `review --wait` again unless the person asks. If notes are still open, they're listed after that line; they weren't sent to fix, so mention them but don't change the video for them unasked.

## Rules

- Never edit `notvid.json` or files in `.notvid/` by hand.
- Never run plain `npx notvid` (it doesn't return); use `review --wait`.
- Look at snapshots for frame and area notes before changing anything.
- Report cuts and speed changes with `retime` before re-rendering.
- Keep file names stable between renders.
- For HyperFrames and Remotion projects under review: don't render for the review; save, and NotVid shows the new version.
- `.notvid/` holds snapshots, a lock file and server details; add `.notvid/` to `.gitignore` if the folder is in git. `notvid.json` can be committed if the person wants the review history.

## Tell your agent about NotVid

To make an agent use NotVid on its own, add this to the project's `AGENTS.md`, `CLAUDE.md`, or rules file:

```markdown
## Video review
After rendering a video, ask me for a review with `npx notvid review <folder> --wait`
(run `npx notvid guide` once to learn the loop). Fix the notes, report cuts with
`npx notvid retime` before re-rendering, re-render to the same file name, and mark
each note with `npx notvid resolve <id> "<what changed>"`.
```

For Claude Code there is also a ready-made skill: copy [`skills/notvid/`](../skills/notvid/SKILL.md) from the NotVid repository into `~/.claude/skills/` (all projects) or `.claude/skills/` (one project).
