import type { PlacedNote } from "../api/types";
import type { TimeRange } from "../review/types";
import type { RangeBar } from "./assignTracks";
import { DeleteX } from "./DeleteX";
import { Waveform } from "./Waveform";

interface Props {
  thumbnails: string[];
  /** For a sound: its waveform takes the place of the thumbnails. */
  waveform?: { peaks: Float32Array | null };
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
  /** The × next to a pin; `null` when notes can't be changed (an old version is on screen). */
  onDeleteNote: ((note: PlacedNote["note"]) => void) | null;
  pointerHandlers: React.DOMAttributes<HTMLDivElement>;
}

/** Frames from across the video (or a sound's waveform), with pins for frame and moment notes and marks where the agent cut. */
export function ThumbnailStrip(p: Props) {
  return (
    <div className="strip" title="Click to jump · drag to comment on a range" {...p.pointerHandlers}>
      {p.waveform && <Waveform peaks={p.waveform.peaks} className="strip-wave" />}
      {p.thumbnails.map((src, i) => (
        <img key={i} src={src} style={{ width: p.thumbnailWidth }} alt="" draggable={false} />
      ))}
      {p.activeBar && <div className="strip-tint" style={{ left: p.leftOf(p.activeBar.start), width: p.widthOf(p.activeBar.start, p.activeBar.end) }} />}
      {p.range && <div className="selection" style={{ left: p.leftOf(p.range.start), width: p.widthOf(p.range.start, p.range.end) }} />}
      {p.frameNotes.map(({ note, at }) => (
        // Stop the strip from starting a range under the pin or its ×.
        <div key={note.id} className="pin-wrap" style={{ left: p.leftOf(at.t!) }} onPointerDown={(event) => event.stopPropagation()}>
          <button
            className={`pin${note.status !== "open" ? " resolved" : ""}${p.activeNoteId === note.id ? " active" : ""}`}
            onClick={() => p.onPickNote(note)}
            title={note.text}
          />
          {note.status === "open" && p.onDeleteNote && <DeleteX note={note} onDelete={p.onDeleteNote} />}
        </div>
      ))}
      {p.cuts.map((t, i) => (
        <div key={i} className="cut" style={{ left: p.leftOf(t) }} title="Cut in this version" />
      ))}
    </div>
  );
}
