import { type RefObject, useEffect, useRef, useState } from "react";
import type { Note, PlacedNote } from "../api/types";
import type { TimeRange } from "../review/types";
import { clamp } from "../shared/dom";
import { DRAFT_BAR_ID, type RangeBar } from "./assignTracks";
import { DRAG_THRESHOLD, MIN_RANGE_SECONDS, RESIZE_HANDLE } from "./sizes";

/** Which part of a bar is being dragged. */
export type BarGrip = "move" | "start" | "end";

/** What the pointer is doing on the timeline. */
export type TimelineDrag =
  | { kind: "scrub" }
  | { kind: "new-range"; startTime: number; startX: number; moved: boolean }
  | { kind: "bar"; bar: RangeBar; grip: BarGrip; startTime: number; startX: number; moved: boolean };

interface Options {
  /** The element whose width is the whole video (wider than the screen when zoomed in). */
  areaRef: RefObject<HTMLDivElement | null>;
  duration: number;
  placed: PlacedNote[];
  setRange: (range: TimeRange | null) => void;
  onSeek: (time: number) => void;
  onPickNote: (note: Note) => void;
  /** A draft range was dragged out or changed. */
  onRangePicked: () => void;
  /** A saved range note was moved or resized. Rejects if the server refused. */
  onMoveNote: (note: Note, start: number, end: number) => Promise<void>;
  /** Called with the bar that was just pressed, so it can get a new track if needed. */
  onBarEdited: (barId: string) => void;
}

/**
 * Pointer handling for the timeline:
 * - press and drag on the ruler: scrub,
 * - click on the strip or empty track area: jump there; drag: pick a new range,
 * - drag a bar: move it; drag one of its ends: resize it; click it: open the note.
 */
export function useTimelineDrag(o: Options) {
  const [drag, setDrag] = useState<TimelineDrag | null>(null);
  /** Where a saved bar is while you drag it, and until the server has its new spot. */
  const [livePosition, setLivePosition] = useState<{ id: string; start: number; end: number } | null>(null);
  const duration = o.duration || 1;
  /** Where the pointer was last seen during a drag, to repeat the move while the timeline scrolls under it. */
  const lastX = useRef<number | null>(null);

  // Drop the local position once the server's matches it (or the note is gone).
  useEffect(() => {
    if (!livePosition || drag) return;
    const saved = o.placed.find(({ note }) => note.id === livePosition.id);
    const near = (a: number | undefined, b: number) => Math.abs((a ?? 0) - b) < 1e-3;
    if (!saved || (near(saved.at.start, livePosition.start) && near(saved.at.end, livePosition.end))) setLivePosition(null);
  }, [o.placed, livePosition, drag]);

  function timeAt(clientX: number): number {
    const rect = o.areaRef.current!.getBoundingClientRect();
    return clamp((clientX - rect.left) / rect.width, 0, 1) * duration;
  }

  function capture(event: React.PointerEvent): boolean {
    if (!o.duration || event.button !== 0) return false;
    event.preventDefault();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    lastX.current = event.clientX;
    return true;
  }

  function startScrub(event: React.PointerEvent) {
    if (!capture(event)) return;
    setDrag({ kind: "scrub" });
    o.onSeek(timeAt(event.clientX));
  }

  function startNewRange(event: React.PointerEvent) {
    if (!capture(event)) return;
    setDrag({ kind: "new-range", startTime: timeAt(event.clientX), startX: event.clientX, moved: false });
  }

  function startBar(bar: RangeBar, event: React.PointerEvent<HTMLElement>) {
    event.stopPropagation(); // the track area behind it would start a new range
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    lastX.current = event.clientX;
    const rect = event.currentTarget.getBoundingClientRect();
    const grip = whichGrip(bar, event.clientX - rect.left, rect.width);
    setDrag({ kind: "bar", bar, grip, startTime: timeAt(event.clientX), startX: event.clientX, moved: false });
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!drag) return;
    lastX.current = event.clientX;
    moveTo(event.clientX);
  }

  function moveTo(clientX: number) {
    if (!drag) return;
    const time = timeAt(clientX);
    if (drag.kind === "scrub") {
      o.onSeek(time);
      return;
    }

    // A press only becomes a drag after the pointer moved a few pixels.
    const moved = drag.moved || Math.abs(clientX - drag.startX) > DRAG_THRESHOLD;
    if (!moved) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });

    if (drag.kind === "new-range") {
      o.setRange({ start: Math.min(time, drag.startTime), end: Math.max(time, drag.startTime) });
      return;
    }

    const { bar, grip } = drag;
    if (!bar.editable) return;
    const { start, end, seekTo } = draggedSpan(bar, grip, time - drag.startTime, duration);
    o.onSeek(seekTo);
    if (bar.note) setLivePosition({ id: bar.id, start, end });
    else o.setRange({ start, end });
  }

  function onPointerUp() {
    const finished = drag;
    setDrag(null);
    lastX.current = null;
    if (!finished || finished.kind === "scrub") return;

    if (finished.kind === "new-range") {
      o.onBarEdited(DRAFT_BAR_ID);
      if (finished.moved) o.onRangePicked();
      else o.onSeek(finished.startTime); // a click: jump there
      return;
    }

    const { bar } = finished;
    o.onBarEdited(bar.id);
    if (!finished.moved) {
      // A click on a bar opens its note.
      if (bar.note) o.onPickNote(bar.note);
      else o.onSeek(bar.start);
      return;
    }
    if (bar.note && livePosition?.id === bar.id) {
      o.onMoveNote(bar.note, livePosition.start, livePosition.end).catch(() => setLivePosition(null));
    } else if (!bar.note) {
      o.onRangePicked();
    }
  }

  // The latest `moveTo` sees the latest drag; `repeatMove` may be called from an animation frame.
  const latestMoveTo = useRef(moveTo);
  latestMoveTo.current = moveTo;
  const repeatMove = () => lastX.current !== null && latestMoveTo.current(lastX.current);

  const pointerHandlers = { onPointerMove, onPointerUp };
  return { drag, livePosition, startScrub, startNewRange, startBar, pointerHandlers, lastX, repeatMove };
}

/** Near either end: resize. Anywhere else (or a bar you can't edit): move. */
function whichGrip(bar: RangeBar, offsetX: number, barWidth: number): BarGrip {
  if (!bar.editable) return "move";
  if (offsetX < RESIZE_HANDLE) return "start";
  if (offsetX > barWidth - RESIZE_HANDLE) return "end";
  return "move";
}

/** The bar's new span after dragging `grip` by `delta` seconds, and where the video should show. */
function draggedSpan(bar: RangeBar, grip: BarGrip, delta: number, duration: number) {
  if (grip === "move") {
    const shift = clamp(delta, -bar.start, duration - bar.end);
    return { start: bar.start + shift, end: bar.end + shift, seekTo: bar.start + shift };
  }
  if (grip === "start") {
    const start = clamp(bar.start + delta, 0, bar.end - MIN_RANGE_SECONDS);
    return { start, end: bar.end, seekTo: start };
  }
  const end = clamp(bar.end + delta, bar.start + MIN_RANGE_SECONDS, duration);
  return { start: bar.start, end, seekTo: end };
}
