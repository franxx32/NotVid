// Calls to the local notvid server (crates/notvid/src/server/api.rs).

import type { Note, NoteKind, NoteStatus, ServerState, Shape } from "./types";

export interface NewNote {
  file: string;
  kind: NoteKind;
  t?: number;
  start?: number;
  end?: number;
  text: string;
  shapes?: Shape[];
  /** PNG data URL of the frame with the drawing. */
  snapshot?: string;
}

export interface SubmitResult {
  /** The number of the round that was sent. */
  round: number;
  open: number;
  videos: number;
  agentWaiting: boolean;
}

export const api = {
  getState: () => request<ServerState>("GET", "/api/state"),

  addNote: (note: NewNote) => request<Note>("POST", "/api/notes", note),

  setStatus: (id: string, status: NoteStatus) => request<void>("PATCH", `/api/notes/${id}`, { status }),

  /** Move or resize a range note on `version` (dragged on the timeline). */
  moveRange: (id: string, version: number, start: number, end: number) =>
    request<void>("PATCH", `/api/notes/${id}`, { version, start, end }),

  /** Add the snapshot to a saved note (a composition's frame is drawn after the note is saved). */
  attachSnapshot: (id: string, snapshot: string) => request<void>("PATCH", `/api/notes/${id}`, { snapshot }),

  /** Change what a note says. */
  editText: (id: string, text: string) => request<void>("PATCH", `/api/notes/${id}`, { text }),

  deleteNote: (id: string) => request<void>("DELETE", `/api/notes/${id}`),

  /** Undo a delete: put `note` back on `file`. The answer has its id, which may be new. */
  restoreNote: (file: string, note: Note, snapshot?: string) => request<Note>("POST", "/api/notes/restore", { file, note, snapshot }),

  /**
   * "Send to agent", for the folder `dir` that the page shows. When trying again after a failure, pass the round from before the first try
   * (`afterRound`): if that try did arrive and only its answer got lost, the round isn't sent twice.
   */
  submit: (dir: string, message: string, afterRound?: number) => request<SubmitResult>("POST", "/api/submit", { dir, message, afterRound }),

  /** "Done": tells a waiting agent the review is over, then NotVid stops. */
  done: () => request<{ agentWaiting: boolean }>("POST", "/api/done"),
};

/** The request got no answer: NotVid stopped, or is starting again. */
export class NotRunningError extends Error {
  constructor() {
    super("NotVid isn't running right now");
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new NotRunningError(); // the browser only says "Failed to fetch"
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(error ?? response.statusText);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

/** A readable message from anything thrown. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
