import type { Note } from "../api/types";

/** The small × on a pin or range bar, shown on hover. Deletes the note (⌘Z brings it back). */
export function DeleteX({ note, onDelete }: { note: Note; onDelete: (note: Note) => void }) {
  return (
    <button
      className="note-x"
      title={`Delete ${note.id}`}
      aria-label={`Delete ${note.id}`}
      // Not a drag, a range or a click on the note behind it.
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onDelete(note);
      }}
    >
      <svg viewBox="0 0 10 10" aria-hidden>
        <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
      </svg>
    </button>
  );
}
