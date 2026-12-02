import type { PlacedNote } from "../api/types";
import type { TimeRange } from "../review/types";
import type { RangeBar } from "./assignTracks";

interface Props {
  thumbnails: string[];
  thumbnailWidth: number;
  /** The range note that is selected, tinted on the strip. */
  activeBar: RangeBar | undefined;
  /** The draft range being picked. */
  range: TimeRange | null;
  frameNotes: PlacedNote[];
  activeNoteId: string | null;
  cuts: number[];
  leftOf: (t: number) => string;
  widthOf: (start: number, end: number) => string;
  onPickNote: (note: PlacedNote["note"]) => void;
  pointerHandlers: React.DOMAttributes<HTMLDivElement>;
}

/** Frames from across the video, with pins for frame notes and marks where the agent cut. */
export function ThumbnailStrip(p: Props) {
  return (
    <div className="strip" title="Click to jump · drag to comment on a range" {...p.pointerHandlers}>
      {p.thumbnails.map((src, i) => (
        <img key={i} src={src} style={{ width: p.thumbnailWidth }} alt="" draggable={false} />
      ))}
      {p.activeBar && <div className="strip-tint" style={{ left: p.leftOf(p.activeBar.start), width: p.widthOf(p.activeBar.start, p.activeBar.end) }} />}
      {p.range && <div className="selection" style={{ left: p.leftOf(p.range.start), width: p.widthOf(p.range.start, p.range.end) }} />}
      {p.frameNotes.map(({ note, at }) => (
        <button
          key={note.id}
          className={`pin${note.status !== "open" ? " resolved" : ""}${p.activeNoteId === note.id ? " active" : ""}`}
          style={{ left: p.leftOf(at.t!) }}
          // Stop the strip from starting a range under the pin.
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => p.onPickNote(note)}
          title={note.text}
        />
      ))}
      {p.cuts.map((t, i) => (
        <div key={i} className="cut" style={{ left: p.leftOf(t) }} title="Cut in this version" />
      ))}
    </div>
  );
}
