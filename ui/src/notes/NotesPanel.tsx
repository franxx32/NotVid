import type { MediaKind, Note, NoteKind, NoteStatus, PlacedNote, Project } from "../api/types";
import { fileWord, kindLabel, NOTE_KINDS } from "../model/media";
import { isOpen } from "../model/notes";
import { plural } from "../shared/format";
import { NoteCard } from "./NoteCard";
import { SendFooter } from "./SendFooter";
import type { Dictation } from "../voice/useDictation";

export type NoteFilter = "all" | NoteKind;

/** Short names for the filter buttons: "All", "Frame" (or "Area", "Moment"), "Range", "Video" (or "Image", "Sound"). */
function filterLabel(filter: NoteFilter, media: MediaKind): string {
  if (filter === "all") return "All";
  if (filter === "video") return media === "audio" ? "Sound" : media === "image" ? "Image" : "Video";
  return kindLabel(filter, media);
}

interface Props {
  /** What's on screen: video, image or sound. */
  media: MediaKind;
  /** Notes of the file on screen. */
  placed: PlacedNote[];
  fps: number;
  showResolved: boolean;
  setShowResolved: (show: boolean) => void;
  filter: NoteFilter;
  setFilter: (filter: NoteFilter) => void;
  activeNoteId: string | null;
  /** The note whose text is open for editing. */
  editingNoteId: string | null;
  onPick: (note: Note) => void;
  onEdit: (note: Note | null) => void;
  onSaveText: (note: Note, text: string) => Promise<boolean>;
  onStatus: (note: Note, status: NoteStatus) => void;
  onDelete: (note: Note) => void;
  project: Project | null;
  agentWaiting: boolean;
  onSend: () => void;
  /** Speaking into a note being edited. */
  dictation: Dictation;
}

/** The right-hand column: the notes of this file, and "Send to agent" at the bottom. */
export function NotesPanel(p: Props) {
  const shown = p.placed.filter(({ note }) => p.filter === "all" || note.kind === p.filter);
  const open = shown.filter(({ note }) => isOpen(note));
  const resolved = shown.filter(({ note }) => !isOpen(note));
  const fixesToCheck = p.placed.filter(({ note }) => note.status === "fixed").length;

  const card = (placed: PlacedNote) => (
    <NoteCard
      key={placed.note.id}
      media={p.media}
      placed={placed}
      fps={p.fps}
      active={p.activeNoteId === placed.note.id}
      editing={p.editingNoteId === placed.note.id}
      onPick={p.onPick}
      onEdit={p.onEdit}
      onSaveText={p.onSaveText}
      onStatus={p.onStatus}
      onDelete={p.onDelete}
      dictation={p.dictation}
    />
  );

  return (
    <aside className="panel notes">
      <div className="panel-head">
        <h2>Notes</h2>
        <span className="count">{open.length}</span>
        <span className="grow" />
        <label className="switch" title="Show notes the agent fixed">
          <span>Resolved{fixesToCheck ? <b className="to-check">{fixesToCheck}</b> : null}</span>
          <input type="checkbox" checked={p.showResolved} onChange={(event) => p.setShowResolved(event.target.checked)} />
          <i />
        </label>
      </div>

      <div className="filters">
        {(["all", ...NOTE_KINDS[p.media]] as NoteFilter[]).map((filter) => (
          <button key={filter} className={p.filter === filter ? "on" : ""} onClick={() => p.setFilter(filter)}>
            {filterLabel(filter, p.media)}
          </button>
        ))}
      </div>

      <div className="note-list">
        {open.length === 0 && !(p.showResolved && resolved.length) && (
          <p className="empty">
            <EmptyMessage media={p.media} hasNotes={p.placed.length > 0} fixesToCheck={fixesToCheck} />
          </p>
        )}
        {open.map(card)}
        {p.showResolved && resolved.length > 0 && (
          <>
            <div className="section-label">Resolved</div>
            {resolved.map(card)}
          </>
        )}
      </div>

      <SendFooter project={p.project} agentWaiting={p.agentWaiting} onSend={p.onSend} />
    </aside>
  );
}

function EmptyMessage({ media, hasNotes, fixesToCheck }: { media: MediaKind; hasNotes: boolean; fixesToCheck: number }) {
  if (!hasNotes) {
    const how = media === "image" ? "Draw on the picture" : media === "audio" ? "Pause at a moment (or drag on the waveform)" : "Pause on a frame, draw on it,";
    return (
      <>
        No notes yet. {how} and press <kbd>C</kbd>.
      </>
    );
  }
  if (fixesToCheck) return <>Nothing open here. {plural(fixesToCheck, "fix")} to check under Resolved.</>;
  return <>Nothing open on this {fileWord(media)}.</>;
}
