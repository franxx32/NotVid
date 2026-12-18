---
name: notvid
description: Get a person's review of a video you rendered (HyperFrames, Remotion, ffmpeg, Manim, any MP4/MOV/WebM), an image (PNG/JPEG/WebP) or a sound (MP3/WAV/OGG) with NotVid, then fix the notes. Use after rendering or re-rendering a video, when the user says "let me review it", "show me the video", "I'll leave notes", "check my notes", or mentions NotVid or notvid.json.
---

# NotVid: video review loop

NotVid opens the video in the user's browser. They leave notes on frames (with drawings), time ranges, or the whole video, then click **Send to agent**. You get the notes, fix the video, and mark each note fixed.

Images and sounds in the same folder work too. On an image, a `frame` note is an **area** (a drawing and a snapshot, no time) and there are no ranges. On a sound, a `frame` note is a **moment** (a time, no drawing). `--json` marks them `"media": "image"` / `"audio"`; `npx notvid guide` has the details.

**HyperFrames and Remotion projects play live, without rendering.** Run `review` on the project folder (or a folder of projects). A HyperFrames composition is listed as `index.html` / `promo/index.html`, a Remotion one by its id, `Reel` / `promo/Reel`; both have `"media": "composition"`. Don't render for the review: each saved edit is a new version and the page reloads it. Run `retime <folder>/<entry> …` *before saving* a timing change. Frame snapshots are drawn by `hyperframes snapshot` or `remotion still` a few seconds after a note is saved. A Remotion project needs its packages installed (`npm install`).

Full guide: run `npx notvid guide` (once per session is enough).

## Loop

1. **Ask for a review.** Tell the user it's open, then:
   ```bash
   npx notvid review <folder> --wait --timeout 540
   ```
   It blocks until they send. Exit `3` = timed out: run it again (nothing is lost). Run it in the background if a review may take long. **Never run plain `npx notvid`**: it doesn't return.
2. **Read the notes.** Each has an id (`n4`), a kind (frame / range / whole video), a time on the current render, and text. For frame notes, **open the snapshot PNG** (`.notvid/snapshots/<id>.png`, relative to the folder) to see what they drew. Apply the "Note for all files" everywhere. `--json` gives the same as JSON.
3. **Timing changes first.** If your fix cuts, inserts, or speeds up part of a video, before re-rendering run one per change, in order:
   ```bash
   npx notvid retime <folder>/<file> --cut START-END          # seconds on the current render
   npx notvid retime <folder>/<file> --insert AT:LENGTH
   npx notvid retime <folder>/<file> --speed START-END:FACTOR
   ```
4. **Re-render to the same file name.** NotVid stores it as a new version and moves the notes onto it.
5. **Mark what you fixed:**
   ```bash
   npx notvid resolve <id> "<concretely what you changed>" --dir <folder>
   ```
   Leave notes you didn't fix open, and tell the user why.
6. Go back to step 1 until the user clicks **Done** (the output says "Review finished", JSON has `"done": true`), a round comes back with no open notes, or the user says it's done. After Done, don't ask for another review unless they ask; notes still open then weren't sent to fix.

## Rules

- Don't edit `notvid.json` or `.notvid/` by hand; use the commands.
- `npx notvid list <folder>` reprints the open notes at any time.
- Needs `ffprobe` (ffmpeg) on `PATH`. If NotVid says it can't read the video's length, ask the user to install ffmpeg.
