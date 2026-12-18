import { useEffect, useRef, useMemo } from "react";
import type { MediaKind, Note, PlacedNote } from "../api/types";
import type { TimeRange } from "../review/types";
import { clamp } from "../shared/dom";
import { useElementSize } from "../shared/useElementSize";
import { assignTracks, DRAFT_BAR_ID, type RangeBar, type TrackMap } from "./assignTracks";
import { RangeTracks } from "./RangeTracks";
import { Ruler } from "./Ruler";
import { BAR_GAP, STRIP_HEIGHT } from "./sizes";
import { type ThumbnailSlot, ThumbnailStrip } from "./ThumbnailStrip";
import { useThumbnails } from "./useThumbnails";
import { useWaveform } from "./useWaveform";
import { useTimelineDrag } from "./useTimelineDrag";
import type { TimelineZoom } from "./useTimelineZoom";
import { ZoomBar } from "./ZoomBar";

/** Dragging within this many pixels of either side of a zoomed-in timeline scrolls it. */
const EDGE_SCROLL_ZONE = 28;
/** …at this many pixels a second for each pixel into that zone (or past the side), up to 80 of them. */
const EDGE_SCROLL_SPEED = 18;

interface Props {
  src: string | null;
  /** Video or audio (images have no timeline). */
  media: MediaKind;
  duration: number;
  time: number;
  aspect: number;
  placed: PlacedNote[];
  cuts: number[];
  range: TimeRange | null;
  setRange: (range: TimeRange | null) => void;
  activeNoteId: string | null;
  onSeek: (time: number) => void;
  onPickNote: (note: Note) => void;
  onRangePicked: () => void;
  onMoveNote: (note: Note, start: number, end: number) => Promise<void>;
  /** The × on a pin or bar. */
  onDeleteNote: (note: Note) => void;
  /** False while an outdated version is on screen. */
  canEdit: boolean;
  /** Which part of the video the timeline shows. */
  zoom: TimelineZoom;
}

/**
 * Under the video, top to bottom:
 * - the ruler (drag to scrub),
 * - the thumbnail strip, or a sound's waveform (click to jump, drag to pick a range; pins for frame notes),
 * - range tracks (drag a bar to move it, drag its ends to resize),
 * - the zoom bar (− / +, and a handle to scroll the zoomed-in timeline).
 * Zoomed in, the ruler, strip and tracks are wider than the screen and slide sideways under it.
 */
export function Timeline(p: Props) {
  const { zoom } = p;
  /** The part on screen. */
  const viewRef = useRef<HTMLDivElement>(null);
  /** The whole video: as wide as the screen, or `zoom` times wider. */
  const areaRef = useRef<HTMLDivElement>(null);
  const { width: viewWidth } = useElementSize(viewRef);
  const width = viewWidth * zoom.zoom;
  const duration = p.duration || 1;

  const isAudio = p.media === "audio";
  // Frames are grabbed from the video file; a live composition has none, so its strip stays empty.
  const thumbnails = useThumbnails(p.media === "video" ? p.src : null, p.duration, p.aspect);
  const { slots, wanted } = thumbnailSlots(width, STRIP_HEIGHT * p.aspect, zoom.start, zoom.end, p.duration);
  const wantedKey = wanted.join(",");
  const { request } = thumbnails;
  // `wantedKey` stands for `wanted`, which is a new array on every render.
  useEffect(() => request(wanted), [wantedKey, request]); // eslint-disable-line react-hooks/exhaustive-deps
  const thumbnailImages: ThumbnailSlot[] = slots.map(({ time, ...slot }) => ({ ...slot, src: thumbnails.nearest(time) }));
  const peaks = useWaveform(isAudio ? p.src : null);

  // Which bar was edited last, so it (and only it) can move to a new track.
  const lastEdited = useRef<string | null>(null);
  const drag = useTimelineDrag({
    areaRef,
    duration: p.duration,
    placed: p.placed,
    setRange: p.setRange,
    onSeek: p.onSeek,
    onPickNote: p.onPickNote,
    onRangePicked: p.onRangePicked,
    onMoveNote: p.onMoveNote,
    onBarEdited: (id) => (lastEdited.current = id),
  });

  const bars = useMemo(() => rangeBars(p.placed, p.range, p.canEdit, drag.livePosition), [p.placed, p.range, p.canEdit, drag.livePosition]);

  // Tracks stay still while a bar is dragged, so it doesn't jump under the pointer.
  const previousTracks = useRef<TrackMap>(new Map());
  const draggingBar = drag.drag?.kind === "bar";
  const tracks = useMemo(() => {
    if (draggingBar && previousTracks.current.size) return previousTracks.current;
    const minGap = width ? (BAR_GAP / width) * duration : 0;
    return assignTracks(bars, minGap, previousTracks.current, lastEdited.current);
  }, [bars, draggingBar, width, duration]);
  previousTracks.current = tracks;
  const trackCount = Math.max(1, ...[...tracks.values()].map((track) => track + 1));

  const percent = (t: number) => (clamp(t, 0, duration) / duration) * 100;
  const leftOf = (t: number) => `${percent(t)}%`;
  const widthOf = (start: number, end: number) => `${percent(end) - percent(start)}%`;

  const frameNotes = p.placed.filter(({ note, at }) => note.kind === "frame" && at.t !== undefined && at.confidence !== "removed");
  const activeBar = bars.find((bar) => bar.id === p.activeNoteId);
  const startNewRange = { onPointerDown: drag.startNewRange, ...drag.pointerHandlers };
  const picking = drag.drag?.kind === "new-range" && drag.drag.moved;

  useEdgeScroll(viewRef, zoom, drag);
  useWheelZoom(viewRef, zoom);
  useFollowPlayhead(p.time / duration, zoom, drag.drag !== null);

  return (
    <div className="timeline">
      <div className="timeline-view" ref={viewRef}>
        <div className="timeline-content" style={{ width: `${zoom.zoom * 100}%`, transform: `translateX(${-zoom.start * 100}%)` }}>
          <Ruler
            duration={p.duration}
            width={width}
            from={zoom.start * duration}
            to={zoom.end * duration}
            leftOf={leftOf}
            pointerHandlers={{ onPointerDown: drag.startScrub, ...drag.pointerHandlers }}
          />
          <div className={`track-area${picking ? " picking" : ""}`} ref={areaRef}>
            <ThumbnailStrip
              thumbnails={thumbnailImages}
              waveform={isAudio ? { peaks } : undefined}
              activeBar={activeBar}
              range={p.range}
              frameNotes={frameNotes}
              activeNoteId={p.activeNoteId}
              cuts={p.cuts}
              leftOf={leftOf}
              widthOf={widthOf}
              onPickNote={p.onPickNote}
              onDeleteNote={p.canEdit ? p.onDeleteNote : null}
              pointerHandlers={startNewRange}
            />
            <RangeTracks
              bars={bars}
              tracks={tracks}
              trackCount={trackCount}
              activeNoteId={p.activeNoteId}
              drag={drag.drag}
              leftOf={leftOf}
              widthOf={widthOf}
              onBarPointerDown={drag.startBar}
              onDeleteNote={p.onDeleteNote}
              areaHandlers={startNewRange}
              pointerHandlers={drag.pointerHandlers}
            />
            <div className="playhead" style={{ left: leftOf(p.time) }} />
          </div>
        </div>
      </div>
      <ZoomBar zoom={zoom} playhead={p.time / duration} />
    </div>
  );
}

/**
 * Thumbnails to draw (only those on screen) and the frame times to grab for them, on-screen first.
 * Frames are grabbed on a grid that doubles as you zoom in, so zoom levels share them
 * and a little zooming doesn't re-grab everything.
 */
function thumbnailSlots(width: number, slotWidth: number, start: number, end: number, duration: number) {
  if (!width || !duration || !slotWidth) return { slots: [], wanted: [] };
  const slotCount = Math.ceil(width / slotWidth);
  const grid = 2 ** Math.ceil(Math.log2(Math.max(1, width / slotWidth)));
  const timeOf = (i: number) => {
    const middle = ((i + 0.5) * slotWidth) / width;
    const cell = Math.min(grid - 1, Math.floor(middle * grid));
    return Math.round(((cell + 0.5) / grid) * duration * 1000) / 1000;
  };
  const first = Math.max(0, Math.floor((start * width) / slotWidth));
  const last = Math.min(slotCount - 1, Math.floor((end * width) / slotWidth));
  const slotPercent = (slotWidth / width) * 100;
  const slots = [];
  for (let i = first; i <= last; i++) slots.push({ key: i, left: `${i * slotPercent}%`, width: `${slotPercent}%`, time: timeOf(i) });

  // On screen first, then a screen's worth on each side, for scrolling.
  const order = slots.map((slot) => slot.key);
  for (let i = 1; i <= last - first + 1; i++) order.push(last + i, first - i);
  const wanted = [...new Set(order.filter((i) => i >= 0 && i < slotCount).map(timeOf))];
  return { slots, wanted };
}

/** While a drag (scrub, range, bar) is held near either side of a zoomed-in timeline, scroll it that way. */
function useEdgeScroll(viewRef: React.RefObject<HTMLDivElement | null>, zoom: TimelineZoom, drag: ReturnType<typeof useTimelineDrag>) {
  const d = drag.drag;
  const active = zoom.zoom > 1 && d !== null && (d.kind === "scrub" || (d.moved && (d.kind !== "bar" || d.bar.editable)));
  const latest = useRef({ zoom, drag });
  latest.current = { zoom, drag };

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const seconds = Math.min(0.1, (now - last) / 1000);
      last = now;
      const view = viewRef.current;
      const x = latest.current.drag.lastX.current;
      if (view && x !== null) {
        const rect = view.getBoundingClientRect();
        const left = rect.left + EDGE_SCROLL_ZONE;
        const right = rect.right - EDGE_SCROLL_ZONE;
        const past = x < left ? x - left : x > right ? x - right : 0;
        if (past) {
          // Apply the drag where the pointer is now (on the timeline as last drawn), then scroll a bit.
          latest.current.drag.repeatMove();
          const pixels = clamp(past, -80, 80) * EDGE_SCROLL_SPEED * seconds;
          latest.current.zoom.panBy(pixels / (rect.width * latest.current.zoom.zoom));
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, viewRef]);
}

/**
 * On the timeline: pinch, or ⌘/Ctrl + wheel, zooms around the pointer.
 * Zoomed in, a sideways swipe, Shift + wheel or a plain wheel scrolls it
 * (a plain wheel scrolls the range tracks instead, if there are more than fit).
 */
function useWheelZoom(viewRef: React.RefObject<HTMLDivElement | null>, zoom: TimelineZoom) {
  const latest = useRef(zoom);
  latest.current = zoom;

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const onWheel = (event: WheelEvent) => {
      const z = latest.current;
      const rect = view.getBoundingClientRect();
      const lineHeight = event.deltaMode === 1 ? 16 : 1;
      const dx = event.deltaX * lineHeight;
      const dy = event.deltaY * lineHeight;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault(); // else the browser zooms the page
        const anchor = z.start + ((event.clientX - rect.left) / rect.width) * (z.end - z.start);
        z.zoomAround(Math.exp(-clamp(dy, -50, 50) * 0.01), anchor);
        return;
      }
      if (z.zoom <= 1) return;
      let sideways = Math.abs(dx) > Math.abs(dy) ? dx : event.shiftKey ? dy : 0;
      if (!sideways) {
        const lanes = (event.target as Element).closest(".lanes");
        if (lanes && lanes.scrollHeight > lanes.clientHeight) return;
        sideways = dy;
      }
      event.preventDefault();
      z.panBy(sideways / (rect.width * z.zoom));
    };
    view.addEventListener("wheel", onWheel, { passive: false });
    return () => view.removeEventListener("wheel", onWheel);
  }, [viewRef]);
}

/**
 * Keep the playhead on screen: when it leaves the part shown, by playing past the edge or by a jump
 * (a note picked in the list), scroll to it. If you scrolled away yourself, it stays where you put it.
 */
function useFollowPlayhead(playhead: number, zoom: TimelineZoom, dragging: boolean) {
  const previous = useRef(playhead);
  const latest = useRef({ zoom, dragging });
  latest.current = { zoom, dragging };
  // Only a move of the playhead scrolls, not a scroll or zoom of yours.
  useEffect(() => {
    const before = previous.current;
    previous.current = playhead;
    const { zoom: z, dragging: held } = latest.current;
    if (z.zoom <= 1 || held || z.contains(playhead)) return;
    const jumped = Math.abs(playhead - before) > (z.end - z.start) / 4;
    if (z.contains(before) || jumped) z.reveal(playhead);
  }, [playhead]);
}

/** Saved range notes (still on this version) plus the draft range, at their live position while dragged. */
function rangeBars(
  placed: PlacedNote[],
  draftRange: TimeRange | null,
  canEdit: boolean,
  live: { id: string; start: number; end: number } | null,
): RangeBar[] {
  const bars: RangeBar[] = placed
    .filter(({ note, at }) => note.kind === "range" && at.start !== undefined && at.end !== undefined && at.confidence !== "removed")
    .map(({ note, at }) => ({ id: note.id, note, start: at.start!, end: at.end!, editable: canEdit && note.status === "open" }));
  if (draftRange) bars.push({ id: DRAFT_BAR_ID, note: null, start: draftRange.start, end: draftRange.end, editable: true });
  return bars.map((bar) => (live?.id === bar.id ? { ...bar, start: live.start, end: live.end } : bar));
}
