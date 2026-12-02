import type { NoteKind } from "../api/types";

/** The comment box that is open: what kind of note it makes, and the text so far. */
export interface CommentDraft {
  kind: NoteKind;
  text: string;
}

/** A start–end span of the video, in seconds. */
export interface TimeRange {
  start: number;
  end: number;
}
