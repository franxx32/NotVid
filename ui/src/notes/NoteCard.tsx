import { useEffect, useRef, useState } from "react";
import type { Anchor, Confidence, MediaKind, Note, NoteStatus, PlacedNote } from "../api/types";
import { CommentTextarea } from "../composer/CommentParts";
import { describeShapes } from "../drawing/geometry";
import { kindLabel } from "../model/media";
import { frameOf, hasMoved } from "../model/notes";
import { timecode } from "../shared/format";
import { MicButton } from "../voice/MicButton";
import { type Dictation, withSpoken } from "../voice/useDictation";

/** Chip text and tooltip for a note that moved on a newer version. */
const MOVED_CHIPS: Partial<Record<Confidence, { label: string; tooltip: string }>> = {
  agent: { label: "moved", tooltip: "The agent said where this moved" },
  unconfirmed: { label: "may have moved", tooltip: "The file changed and nobody said how. Check that this is still the right spot." },
  removed: { label: "cut out", tooltip: "This part was cut from the new version" },
};

interface Props {
  media: MediaKind;
  placed: PlacedNote;
  fps: number;
  active: boolean;
  /** Its text is open for editing. */
  editing: boolean;
  onPick: (note: Note) => void;
  onEdit: (note: Note | null) => void;
  onSaveText: (note: Note, text: string) => Promise<boolean>;
  onStatus: (note: Note, status: NoteStatus) => void;
  onDelete: (note: Note) => void;
  dictation: Dictation;
}

/** One note in the Notes panel. Click it to jump there; Edit (or double-click the text) to change what it says. */
export function NoteCard({ media, placed: { note, at }, fps, active, editing, onPick, onEdit, onSaveText, onStatus, onDelete, dictation }: Props) {
  const chip = hasMoved(note, at) && at.confidence ? MOVED_CHIPS[at.confidence] : undefined;
  const canEdit = note.status === "open";
  const ref = useRef<HTMLElement>(null);

  // A note picked on the timeline scrolls into view here.
  useEffect(() => {
    if (active || editing) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, editing]);

  return (
    <article ref={ref} className={`note ${note.status}${active ? " active" : ""}${editing ? " editing" : ""}`} onClick={() => onPick(note)}>
      <header>
        <NotePosition media={media} note={note} at={at} fps={fps} />
        {chip && (
          <span className={`chip ${at.confidence}`} title={chip.tooltip}>
            {chip.label}
          </span>
        )}
        <span className="grow" />
        <span className="mono id">{note.id}</span>
        {/* On hover; the selected card has the bigger Edit / Delete buttons below instead. */}
        {canEdit && !editing && !active && (
          <button
            className="x edit"
            title="Edit note"
            onClick={(event) => {
              event.stopPropagation(); // the card's click would only select it
              onEdit(note);
            }}
          >
            <PencilIcon />
          </button>
        )}
        {canEdit && !active && (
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

      {editing ? (
        <TextEditor key={note.id} id={note.id} dictation={dictation} text={note.text} onSave={(text) => onSaveText(note, text)} onClose={() => onEdit(null)} />
      ) : (
        <p className="text" onDoubleClick={canEdit ? () => onEdit(note) : undefined} title={canEdit ? "Double-click to edit" : undefined}>
          {note.text}
        </p>
      )}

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

      {canEdit && active && !editing && <OpenActions note={note} onEdit={onEdit} onDelete={onDelete} />}

      {note.status !== "open" && <ResolvedActions note={note} onStatus={onStatus} />}
    </article>
  );
}

/** The note's text in a box: Enter saves, Shift+Enter is a new line, Esc cancels. */
interface EditorProps {
  id: string;
  text: string;
  dictation: Dictation;
  onSave: (text: string) => Promise<boolean>;
  onClose: () => void;
}

function TextEditor({ id, text, dictation, onSave, onClose }: EditorProps) {
  const [value, setValue] = useState(text);
  const [saving, setSaving] = useState(false);
  const trimmed = value.trim();
  const canSave = trimmed.length > 0 && !saving;

  // Start typing at the end of the text, not before it.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const textarea = box.current?.querySelector("textarea");
    textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
  }, []);

  // The mic adds what you say after the text that's there.
  const owner = `note:${id}`;
  const { stop } = dictation;
  useEffect(() => () => stop(owner), [stop, owner]);
  const mic = dictation.supported
    ? {
        listening: dictation.owner === owner,
        toggle: () => {
          if (dictation.owner === owner) return stop(owner);
          const before = value;
          dictation.start(owner, (spoken) => setValue(withSpoken(before, spoken)));
        },
      }
    : null;

  async function save() {
    if (!canSave) return;
    stop(owner);
    if (trimmed === text.trim()) return onClose(); // nothing changed
    setSaving(true);
    const saved = await onSave(trimmed);
    setSaving(false);
    if (saved) onClose();
  }

  return (
    // Clicks and keys in here are for the editor, not the card or the page.
    <div className="note-edit" ref={box} onClick={(event) => event.stopPropagation()}>
      <CommentTextarea value={value} placeholder="What should change?" onChange={setValue} onSave={save} canSave={canSave} onEscape={onClose} focusKey={null} />
      <div className="note-edit-foot">
        <MicButton mic={mic} holdKey={false} />
        <span className="grow" />
        <button className="ghost small" onClick={onClose}>
          Cancel
        </button>
        <button className="primary small" disabled={!canSave} onClick={save}>
          {saving ? "Saving…" : "Save"} <kbd>↵</kbd>
        </button>
      </div>
    </div>
  );
}

function PencilIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M11.2 2.3a1.6 1.6 0 0 1 2.3 2.3L5.3 12.8 2.5 13.5l.7-2.8z" />
    </svg>
  );
}

/**
 * Badge plus time: "Frame f 372 · 00:12.40", "Range 00:03.00 – 00:05.50" or "Whole video".
 * On an image: "Area"; on a sound: "Moment 00:04.50".
 */
function NotePosition({ media, note, at, fps }: { media: MediaKind; note: Note; at: Anchor; fps: number }) {
  if (note.kind === "frame" && media === "image") return <span className="badge frame">Area</span>;
  if (note.kind === "frame" && media === "audio") {
    return (
      <>
        <span className="badge frame">Moment</span>
        <span className="mono at">{timecode(at.t)}</span>
      </>
    );
  }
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
  return <span className="badge video">{kindLabel("video", media)}</span>;
}

/** On the selected open note: Edit and Delete (Delete key too; ⌘Z brings it back). */
function OpenActions({ note, onEdit, onDelete }: { note: Note; onEdit: Props["onEdit"]; onDelete: Props["onDelete"] }) {
  return (
    <footer onClick={(event) => event.stopPropagation()}>
      <button className="ghost small" onClick={() => onEdit(note)}>
        <PencilIcon /> Edit
      </button>
      <span className="grow" />
      <button className="ghost small danger" onClick={() => onDelete(note)} title="Delete note (Delete key)">
        <TrashIcon /> Delete
      </button>
    </footer>
  );
}

function TrashIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5" />
    </svg>
  );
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
