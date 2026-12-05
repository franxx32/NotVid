import { useRef } from "react";
import { errorMessage } from "../api/client";

/**
 * One note across undo and redo. Deleting a note and undoing that can give it a new id
 * (if a newer note took the old one), so every step about a note holds its handle, not its id.
 */
export interface NoteHandle {
  id: string;
}

/** Something you did, and how to take it back and do it again. */
export interface Step {
  /** "delete n3": shown as "Undid delete n3". */
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

/** How many steps ⌘Z can go back. */
const MAX_STEPS = 100;

/**
 * Undo and redo for what you did to notes on this page (add, delete, edit, move, status).
 * The history lives in the page: reloading it starts a new one.
 */
export function useHistory(showToast: (message: string) => void) {
  const done = useRef<Step[]>([]);
  const undone = useRef<Step[]>([]);
  /** A step is on its way to the server: the next ⌘Z waits for it instead of racing it. */
  const busy = useRef(false);
  /** Current id → its handle. */
  const handles = useRef(new Map<string, NoteHandle>());

  /** The handle for a note that exists now. */
  function handleFor(id: string): NoteHandle {
    let handle = handles.current.get(id);
    if (!handle) {
      handle = { id };
      handles.current.set(id, handle);
    }
    return handle;
  }

  /** A note just made: a new handle, even if an old, deleted note once had this id. */
  function freshHandle(id: string): NoteHandle {
    const handle = { id };
    handles.current.set(id, handle);
    return handle;
  }

  /** The note came back under `id`. */
  function moved(handle: NoteHandle, id: string) {
    if (handles.current.get(handle.id) === handle) handles.current.delete(handle.id);
    handle.id = id;
    handles.current.set(id, handle);
  }

  function record(step: Step) {
    done.current.push(step);
    if (done.current.length > MAX_STEPS) done.current.shift();
    undone.current = []; // a new action ends the redo path
  }

  async function run(from: Step[], to: Step[], direction: "undo" | "redo") {
    if (busy.current) return;
    const step = from.pop();
    if (!step) {
      showToast(direction === "undo" ? "Nothing to undo" : "Nothing to redo");
      return;
    }
    busy.current = true;
    try {
      await step[direction]();
      to.push(step);
      showToast(`${direction === "undo" ? "Undid" : "Redid"} ${step.label}`);
    } catch (error) {
      // The note changed under us (the agent resolved it, another tab deleted it…): drop the step.
      showToast(`Couldn't ${direction} ${step.label}: ${errorMessage(error)}`);
    } finally {
      busy.current = false;
    }
  }

  return {
    handleFor,
    freshHandle,
    moved,
    record,
    undo: () => run(done.current, undone.current, "undo"),
    redo: () => run(undone.current, done.current, "redo"),
  };
}

export type History = ReturnType<typeof useHistory>;
