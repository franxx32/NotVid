import type { Anchor, Confidence, Note, NoteStatus, PlacedNote } from "../api/types";
import { describeShapes } from "../drawing/geometry";
import { frameOf, hasMoved } from "../model/notes";
import { timecode } from "../shared/format";

/** Chip text and tooltip for a note that moved on a newer version. */
const MOVED_CHIPS: Partial<Record<Confidence, { label: string; tooltip: string }>> = {
  agent: { label: "moved", tooltip: "The agent said where this moved" },
  unconfirmed: { label: "may have moved", tooltip: "The video changed and nobody said how. Check that this is still the right spot." },
  removed: { label: "cut out", tooltip: "This part was cut from the new version" },
};

interface Props {
  placed: PlacedNote;
  fps: number;
  active: boolean;
  onPick: (note: Note) => void;
  onStatus: (note: Note, status: NoteStatus) => void;
  onDelete: (note: Note) => void;
}

/** One note in the Notes panel. Click it to jump there. */
export function NoteCard({ placed: { note, at }, fps, active, onPick, onStatus, onDelete }: Props) {
  const chip = hasMoved(note, at) && at.confidence ? MOVED_CHIPS[at.confidence] : undefined;

  return (
    <article className={`note ${note.status}${active ? " active" : ""}`} onClick={() => onPick(note)}>
      <header>
        <NotePosition note={note} at={at} fps={fps} />
        {chip && (
          <span className={`chip ${at.confidence}`} title={chip.tooltip}>
            {chip.label}
          </span>
        )}
        <span className="grow" />
        <span className="mono id">{note.id}</span>
        {note.status === "open" && (
          <button
            className="x"
            title="Delete note"
            onClick={(event) => {
              event.stopPropagation(); // don't also open the note
              onDelete(note);
            }}
          >
            ×
          </button>
        )}
      </header>

      <p className="text">{note.text}</p>

      {(note.snapshot || note.shapes?.length) && (
        <div className="extras">
          {note.snapshot && <img className="snap" src={`/snapshots/${note.id}.png`} alt="" loading="lazy" />}
          {note.shapes?.length ? <span className="shapes">{describeShapes(note.shapes)}</span> : null}
        </div>
      )}

      {note.resolution && (
        <div className="reply">
          <span className="who">{note.resolution.by}</span>
          {note.resolution.message}
        </div>
      )}

      {note.status !== "open" && <ResolvedActions note={note} onStatus={onStatus} />}
    </article>
  );
}

/** Badge plus time: "Frame f 372 · 00:12.40", "Range 00:03.00 – 00:05.50" or "Whole video". */
function NotePosition({ note, at, fps }: { note: Note; at: Anchor; fps: number }) {
  if (note.kind === "frame") {
    return (
      <>
        <span className="badge frame">Frame</span>
        <span className="mono at">
          f {frameOf(at, fps)} · {timecode(at.t)}
        </span>
      </>
    );
  }
  if (note.kind === "range") {
    return (
      <>
        <span className="badge range">Range</span>
        <span className="mono at">
          {timecode(at.start)} – {timecode(at.end)}
        </span>
      </>
    );
  }
  return <span className="badge video">Whole video</span>;
}

/** Reopen, or "Looks good" for a fix the agent made. */
function ResolvedActions({ note, onStatus }: { note: Note; onStatus: Props["onStatus"] }) {
  return (
    <footer onClick={(event) => event.stopPropagation()}>
      <button className="ghost small" onClick={() => onStatus(note, "open")}>
        Reopen
      </button>
      {note.status === "fixed" && (
        <button className="soft small" onClick={() => onStatus(note, "accepted")}>
          Looks good
        </button>
      )}
      {note.status === "accepted" && <span className="ok-label">Accepted</span>}
    </footer>
  );
}
