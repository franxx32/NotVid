import { useMemo, useRef } from "react";
import type { MediaKind, Note, PlacedNote } from "../api/types";
import type { TimeRange } from "../review/types";
import { clamp } from "../shared/dom";
import { useElementSize } from "../shared/useElementSize";
import { assignTracks, DRAFT_BAR_ID, type RangeBar, type TrackMap } from "./assignTracks";
import { RangeTracks } from "./RangeTracks";
import { Ruler } from "./Ruler";
import { BAR_GAP, STRIP_HEIGHT } from "./sizes";
import { ThumbnailStrip } from "./ThumbnailStrip";
import { useSettled, useThumbnails } from "./useThumbnails";
import { useWaveform } from "./useWaveform";
import { useTimelineDrag } from "./useTimelineDrag";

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
}

/**
 * Under the video, top to bottom:
 * - the ruler (drag to scrub),
 * - the thumbnail strip, or a sound's waveform (click to jump, drag to pick a range; pins for frame notes),
 * - range tracks (drag a bar to move it, drag its ends to resize).
 */
export function Timeline(p: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(areaRef);
  const duration = p.duration || 1;

  // Thumbnails: wait for the width to settle, so resizing the window doesn't re-grab them constantly.
  const thumbnailWidth = STRIP_HEIGHT * p.aspect;
  const settledWidth = useSettled(width, 250);
  const thumbnailCount = settledWidth ? Math.max(1, Math.ceil(settledWidth / thumbnailWidth)) : 0;
  const isAudio = p.media === "audio";
  const thumbnails = useThumbnails(isAudio ? null : p.src, p.duration, thumbnailCount, p.aspect);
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

  return (
    <div className="timeline">
      <Ruler duration={p.duration} width={width} leftOf={leftOf} pointerHandlers={{ onPointerDown: drag.startScrub, ...drag.pointerHandlers }} />
      <div className={`track-area${picking ? " picking" : ""}`} ref={areaRef}>
        <ThumbnailStrip
          thumbnails={thumbnails}
          waveform={isAudio ? { peaks } : undefined}
          thumbnailWidth={thumbnailWidth}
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
  );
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
