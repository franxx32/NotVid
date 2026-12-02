// Putting range bars on tracks so that bars on one track never overlap.

import type { Note } from "../api/types";

/** A range on the timeline: a saved range note, or the range you are writing a comment for. */
export interface RangeBar {
  id: string;
  /** `null` for the unsaved draft range. */
  note: Note | null;
  start: number;
  end: number;
  /** Can be moved and resized. */
  editable: boolean;
}

/** The id the unsaved draft range uses. */
export const DRAFT_BAR_ID = "__draft";

/** Bar id → track number (0 = top). */
export type TrackMap = Map<string, number>;

/**
 * Give each bar a track.
 *
 * - A bar keeps the track it had before (`previous`) while it still fits there.
 *   Bars nobody touched never move.
 * - A bar that needs a new place (a new range, or the one you just moved onto
 *   another) goes on the top track if it fits there; otherwise a new track is
 *   added on top and the others move down.
 * - On first load, older notes are placed first, so the newest overlapping ones end up on top.
 *
 * `minGap` is the smallest gap between bars on one track, in seconds.
 * `edited` is the bar that was just moved or resized, if any.
 */
export function assignTracks(bars: RangeBar[], minGap: number, previous: TrackMap, edited: string | null): TrackMap {
  // While working, track numbers can go negative (new tracks added above 0); they are renumbered at the end.
  const tracks = new TrackSet(minGap);

  const keepsOldTrack = (bar: RangeBar) => previous.has(bar.id) && bar.id !== edited;
  const wasEdited = (bar: RangeBar) => previous.has(bar.id) && bar.id === edited;
  const isNew = (bar: RangeBar) => !previous.has(bar.id);

  // 1. Untouched bars stay where they were. If two now clash, the later one has to move.
  const needsNewTrack: RangeBar[] = [];
  const untouched = bars.filter(keepsOldTrack).sort((a, b) => previous.get(a.id)! - previous.get(b.id)!);
  for (const bar of untouched) {
    if (!tracks.tryPlace(bar, previous.get(bar.id)!)) needsNewTrack.push(bar);
  }

  // 2. The bar you just edited stays on its track if it still fits.
  for (const bar of bars.filter(wasEdited)) {
    if (!tracks.tryPlace(bar, previous.get(bar.id)!)) needsNewTrack.push(bar);
  }

  // 3. Everything else goes on top.
  const newBars = bars.filter(isNew).sort(olderFirst);
  for (const bar of [...needsNewTrack, ...newBars]) {
    const top = tracks.topTrack();
    if (!tracks.tryPlace(bar, top)) tracks.place(bar, top - 1);
  }

  return tracks.numberedFromZero();
}

/** The tracks being filled, and which spans each one holds. */
class TrackSet {
  private spans = new Map<number, [number, number][]>();
  private placed: TrackMap = new Map();

  constructor(private minGap: number) {}

  fits(track: number, bar: RangeBar): boolean {
    const taken = this.spans.get(track) ?? [];
    return !taken.some(([start, end]) => bar.start < end + this.minGap && start < bar.end + this.minGap);
  }

  place(bar: RangeBar, track: number) {
    this.spans.set(track, [...(this.spans.get(track) ?? []), [bar.start, bar.end]]);
    this.placed.set(bar.id, track);
  }

  /** Place the bar if it fits; returns whether it did. */
  tryPlace(bar: RangeBar, track: number): boolean {
    if (!this.fits(track, bar)) return false;
    this.place(bar, track);
    return true;
  }

  /** The highest track in use (0 when empty). */
  topTrack(): number {
    const used = [...this.spans.keys()];
    return used.length ? Math.min(...used) : 0;
  }

  /** Tracks renumbered 0, 1, 2… from the top, with empty ones closed up. */
  numberedFromZero(): TrackMap {
    const used = [...new Set(this.placed.values())].sort((a, b) => a - b);
    return new Map([...this.placed].map(([id, track]) => [id, used.indexOf(track)]));
  }
}

/** Older notes first (by creation time, then by id number); the draft range last. */
function olderFirst(a: RangeBar, b: RangeBar): number {
  const idNumber = (bar: RangeBar) => (bar.note ? Number(bar.note.id.replace(/\D/g, "")) || 0 : Infinity);
  const created = (bar: RangeBar) => bar.note?.createdAt ?? "~"; // "~" sorts after any date
  return created(a).localeCompare(created(b)) || idNumber(a) - idNumber(b);
}
