// Calls to the local notvid server (crates/notvid/src/server/api.rs).

import type { Note, NoteKind, NoteStatus, ServerState, Shape } from "./types";

/** The server didn't recognise this tab: it wasn't opened from the CLI's sign-in link. */
export class NotSignedInError extends Error {}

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

  /** Change what a note says. */
  editText: (id: string, text: string) => request<void>("PATCH", `/api/notes/${id}`, { text }),

  deleteNote: (id: string) => request<void>("DELETE", `/api/notes/${id}`),

  /** Undo a delete: put `note` back on `file`. The answer has its id, which may be new. */
  restoreNote: (file: string, note: Note, snapshot?: string) => request<Note>("POST", "/api/notes/restore", { file, note, snapshot }),

  /** "Send to agent". */
  submit: (message: string) => request<SubmitResult>("POST", "/api/submit", { message }),

  /** "Done": tells a waiting agent the review is over, then NotVid stops. */
  done: () => request<{ agentWaiting: boolean }>("POST", "/api/done"),
};

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: response.statusText }));
    const message = error ?? response.statusText;
    throw response.status === 401 ? new NotSignedInError(message) : new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

/** A readable message from anything thrown. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
