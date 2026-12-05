import type { Note } from "../api/types";
import { timecode } from "../shared/format";
import { DeleteX } from "./DeleteX";
import type { RangeBar, TrackMap } from "./assignTracks";
import { MAX_VISIBLE_TRACKS, TRACK_HEIGHT, trackTop, tracksHeight } from "./sizes";
import type { TimelineDrag } from "./useTimelineDrag";

interface Props {
  bars: RangeBar[];
  tracks: TrackMap;
  trackCount: number;
  activeNoteId: string | null;
  drag: TimelineDrag | null;
  leftOf: (t: number) => string;
  widthOf: (start: number, end: number) => string;
  onBarPointerDown: (bar: RangeBar, event: React.PointerEvent<HTMLElement>) => void;
  onDeleteNote: (note: Note) => void;
  /** On the empty space between bars: start a new range. */
  areaHandlers: React.DOMAttributes<HTMLDivElement>;
  pointerHandlers: React.DOMAttributes<HTMLDivElement>;
}

/** Range notes as bars on tracks under the strip. Overlapping ranges sit on separate tracks. */
export function RangeTracks(p: Props) {
  return (
    <div className="lanes" style={{ maxHeight: tracksHeight(MAX_VISIBLE_TRACKS) }}>
      <div className="lanes-inner" style={{ height: tracksHeight(p.trackCount) }} title="Drag to comment on a range" {...p.areaHandlers}>
        {Array.from({ length: p.trackCount }, (_, i) => (
          <div key={i} className="lane-bg" style={{ top: trackTop(i), height: TRACK_HEIGHT }} />
        ))}
        {p.bars.map((bar) => {
          const dragging = p.drag?.kind === "bar" && p.drag.bar.id === bar.id ? p.drag.grip : null;
          return (
            <RangeBarView
              key={bar.id}
              bar={bar}
              top={trackTop(p.tracks.get(bar.id) ?? 0)}
              left={p.leftOf(bar.start)}
              width={p.widthOf(bar.start, bar.end)}
              active={p.activeNoteId === bar.id}
              dragging={dragging}
              onPointerDown={(event) => p.onBarPointerDown(bar, event)}
              onDelete={p.onDeleteNote}
              pointerHandlers={p.pointerHandlers}
            />
          );
        })}
      </div>
    </div>
  );
}

interface BarProps {
  bar: RangeBar;
  top: number;
  left: string;
  width: string;
  active: boolean;
  /** Which part is being dragged, if any. */
  dragging: string | null;
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onDelete: (note: Note) => void;
  pointerHandlers: React.DOMAttributes<HTMLDivElement>;
}

function RangeBarView({ bar, top, left, width, active, dragging, onPointerDown, onDelete, pointerHandlers }: BarProps) {
  const label = bar.note ? bar.note.text : "New range";
  const className = [
    "bar",
    bar.note ? "" : "draft",
    bar.note && bar.note.status !== "open" ? "resolved" : "",
    bar.editable ? "editable" : "",
    active ? "active" : "",
    dragging ? `dragging ${dragging}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const tooltip = `${label}\n${timecode(bar.start)} – ${timecode(bar.end)}${bar.editable ? "\nDrag to move · drag an end to resize" : ""}`;

  return (
    <div className={className} style={{ left, width, top, height: TRACK_HEIGHT }} onPointerDown={onPointerDown} {...pointerHandlers} title={tooltip}>
      {bar.editable && <i className="grip l" />}
      <span className="label">{label}</span>
      {bar.editable && <i className="grip r" />}
      {/* Saved notes you can change get a × on hover (not while dragging). */}
      {bar.note && bar.editable && !dragging && <DeleteX note={bar.note} onDelete={onDelete} />}
    </div>
  );
}
