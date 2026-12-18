// Videos, images and sounds: what each kind of file allows, and the words for it. No React here.

import type { MediaKind, NoteKind, Video } from "../api/types";

export const mediaOf = (video: Video | null | undefined): MediaKind => video?.media ?? "video";

/** The note kinds that make sense on each kind of file, in the order the comment box shows them. */
export const NOTE_KINDS: Record<MediaKind, NoteKind[]> = {
  video: ["frame", "range", "video"],
  image: ["frame", "video"],
  audio: ["frame", "range", "video"],
  composition: ["frame", "range", "video"],
};

/** Which tool a live composition comes from. */
export type CompositionEngine = "hyperframes" | "remotion";

/** A HyperFrames composition is its `index.html`; a Remotion one is named by its id (`promo/Reel`). */
export function compositionEngine(file: string): CompositionEngine {
  return file === "index.html" || file.endsWith("/index.html") ? "hyperframes" : "remotion";
}

/** Played and noted like a video: a rendered video, or a composition (HyperFrames, Remotion) played live. */
export const isMovingPicture = (media: MediaKind) => media === "video" || media === "composition";

/** "Frame" on a video is an "Area" on an image and a "Moment" on a sound. */
export function kindLabel(kind: NoteKind, media: MediaKind): string {
  if (kind === "frame") return media === "image" ? "Area" : media === "audio" ? "Moment" : "Frame";
  if (kind === "range") return "Range";
  return `Whole ${fileWord(media)}`;
}

/** "video", "image", "sound". A composition is a video that isn't rendered yet. */
export function fileWord(media: MediaKind): string {
  return media === "audio" ? "sound" : media === "composition" ? "video" : media;
}

/** "video" when every file is a video, else "file": "3 notes in 2 files". */
export function filesWord(videos: Video[]): string {
  return videos.every((video) => isMovingPicture(mediaOf(video))) ? "video" : "file";
}

/**
 * A sound has no frames. The page still counts in steps so the frame-based code works:
 * 100 per second, so a moment is kept to the hundredth of a second (as the time is shown).
 */
export const AUDIO_STEPS_PER_SECOND = 100;
/** ← / → move a sound by this many steps (0.1 s); Shift moves 1 s. */
export const AUDIO_ARROW_STEP = 10;
