// Rules about notes and versions, shared by the whole page. No React here.

import type { Anchor, Note, PlacedNote, Project, Version, Video } from "../api/types";

export const latestVersion = (video: Video): Version | undefined => video.versions[video.versions.length - 1];

export const isOpen = (note: Note) => note.status === "open";

/** Where a note sits on version `v` (same rule as `Note::anchor_for` in Rust). */
export function anchorFor(note: Note, v: number): Anchor {
  const written = { t: note.t, frame: note.frame, start: note.start, end: note.end };
  if (v === note.version) return { ...written, confidence: note.confidence };

  // The newest known position at or before `v`.
  const knownVersions = Object.keys(note.positions ?? {})
    .map(Number)
    .filter((known) => known <= v)
    .sort((a, b) => a - b);
  const newest = knownVersions[knownVersions.length - 1];
  return newest !== undefined ? note.positions![String(newest)] : written;
}

/** Every note of `video`, placed on version `v`, in time order (whole-video notes first). */
export function placeNotes(video: Video, v: number): PlacedNote[] {
  const sortKey = ({ note, at }: PlacedNote) => (note.kind === "video" ? -1 : ((note.kind === "frame" ? at.t : at.start) ?? 0));
  return video.notes.map((note) => ({ note, at: anchorFor(note, v) })).sort((a, b) => sortKey(a) - sortKey(b));
}

/** True when the note sits somewhere else on this version than where it was written. */
export function hasMoved(note: Note, at: Anchor): boolean {
  if (note.kind === "video" || !at.confidence || at.confidence === "same") return false;
  if (at.confidence === "removed" || at.confidence === "unconfirmed") return true;
  const near = (a?: number, b?: number) => Math.abs((a ?? 0) - (b ?? 0)) < 1e-3;
  if (note.kind === "frame") return !near(at.t, note.t);
  return !near(at.start, note.start) || !near(at.end, note.end);
}

/** How many open notes moved when going to version `v`. */
export function countMovedNotes(video: Video, v: number): number {
  return video.notes.filter((note) => isOpen(note) && hasMoved(note, anchorFor(note, v))).length;
}

/** The frame number of a frame note's position. */
export function frameOf(at: Anchor, fps: number): number {
  return at.frame ?? Math.round((at.t ?? 0) * fps);
}

export function openNoteCount(project: Project | null): number {
  return (project?.videos ?? []).reduce((sum, video) => sum + video.notes.filter(isOpen).length, 0);
}

/** Times on version `version` where the agent cut something out (from its time map). */
export function cutsIn(version: Version | undefined): number[] {
  const map = version?.timeMap;
  if (!map?.length) return [];
  const segments = [...map].sort((a, b) => a.new[0] - b.new[0]);
  const cuts: number[] = [];
  if (segments[0].old[0] > 1e-3) cuts.push(segments[0].new[0]);
  for (let i = 1; i < segments.length; i++) {
    const gapInOldTimeline = Math.abs(segments[i].old[0] - segments[i - 1].old[1]) > 1e-3;
    if (gapInOldTimeline) cuts.push(segments[i].new[0]);
  }
  return cuts;
}

/** Shapes of open (or active) frame notes on `frame`, to show on the video. */
export function savedShapesOn(placed: PlacedNote[], frame: number, fps: number, activeId: string | null) {
  return placed
    .filter(({ note, at }) => note.kind === "frame" && note.shapes?.length && at.confidence !== "removed")
    .filter(({ note }) => isOpen(note) || note.id === activeId)
    .filter(({ at }) => frameOf(at, fps) === frame)
    .flatMap(({ note }) => note.shapes ?? []);
}
