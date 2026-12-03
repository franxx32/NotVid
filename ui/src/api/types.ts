// The data the server sends. These mirror the Rust types in
// crates/notvid-core/src/model/ (see note.rs, video.rs, project.rs).

export type NoteKind = "frame" | "range" | "video";
export type NoteStatus = "open" | "fixed" | "accepted";
/** How sure we are about a note's position on a newer version. */
export type Confidence = "same" | "agent" | "unconfirmed" | "removed";

/** A drawing on a frame. Coordinates are 0–1 fractions of the frame. */
export type Shape =
  | { type: "pen"; points: [number, number][] }
  | { type: "circle"; x: number; y: number; w: number; h: number }
  | { type: "rect"; x: number; y: number; w: number; h: number }
  | { type: "arrow"; x1: number; y1: number; x2: number; y2: number };

/** Where a note sits on one version. Frame notes use `t`/`frame`, range notes `start`/`end`. */
export interface Anchor {
  t?: number;
  frame?: number;
  start?: number;
  end?: number;
  confidence?: Confidence;
}

export interface Note extends Anchor {
  id: string;
  kind: NoteKind;
  /** The version it was written on; the Anchor fields are its position there. */
  version: number;
  text: string;
  shapes?: Shape[];
  snapshot?: string;
  status: NoteStatus;
  /** Positions on later versions, keyed by version number. */
  positions?: Record<string, Anchor>;
  resolution?: { by: string; message: string; at: string };
  createdAt: string;
}

export interface TimeMapSegment {
  old: [number, number];
  new: [number, number];
}

/** One render of a video file. */
export interface Version {
  v: number;
  hash: string;
  duration: number;
  fps: number;
  width: number;
  height: number;
  codec?: string;
  seenAt: string;
  timeMap?: TimeMapSegment[];
  timeMapSource?: string;
}

export interface Video {
  file: string;
  versions: Version[];
  notes: Note[];
  missing?: boolean;
}

export interface Session {
  round: number;
  status: "reviewing" | "submitted" | "done";
  submittedAt?: string;
  message?: string;
}

export interface Project {
  schema: number;
  revision: number;
  session: Session;
  videos: Video[];
}

/** `GET /api/state` */
export interface ServerState {
  dir: string;
  name: string;
  agentWaiting: boolean;
  project: Project;
}

/** A note together with where it sits on the version on screen. */
export interface PlacedNote {
  note: Note;
  at: Anchor;
}
