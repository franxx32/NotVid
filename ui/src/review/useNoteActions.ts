import { type Dispatch, type RefObject, type SetStateAction, useRef, useState } from "react";
import { api, errorMessage } from "../api/client";
import type { Note, NoteStatus, Project, Shape, Version, Video } from "../api/types";
import { captureCompositionFrame, captureFrame, captureImage } from "../drawing/snapshot";
import { CompositionPlayable, type Playable, RemotionPlayable } from "../player/playable";
import { mediaOf } from "../model/media";
import { frameAt, timeOfFrame } from "../model/frames";
import { anchorFor, frameOf } from "../model/notes";
import type { Draft } from "./useDraft";
import type { History, NoteHandle } from "./useHistory";

interface Options {
  project: Project | null;
  video: Video | null;
  version: Version | undefined;
  fps: number;
  videoRef: RefObject<Playable | null>;
  /** The picture, when the file is an image. */
  imageRef: RefObject<HTMLImageElement | null>;
  draft: Draft;
  history: History;
  seek: (time: number) => void;
  setActiveNote: Dispatch<SetStateAction<string | null>>;
  showToast: (message: string) => void;
  /** Called after a note is saved. */
  onSaved: () => void;
}

/** What it takes to bring a deleted note back. */
interface Deleted {
  file: string;
  note: Note;
  /** Its snapshot as a data URL: the server deletes the file with the note. */
  snapshot?: string;
}

/**
 * Saving, opening, moving, editing and deleting notes. Each change goes into the
 * undo history (⌘Z / ⌘⇧Z). Errors show as a toast.
 */
export function useNoteActions(options: Options) {
  const { video, version, fps, videoRef, imageRef, draft, history, seek, setActiveNote, showToast, onSaved } = options;
  const media = mediaOf(video);
  const [saving, setSaving] = useState(false);

  // Undo can run long after the click, so it reads the newest project, not the one from back then.
  const project = useRef(options.project);
  project.current = options.project;
  /** Notes deleted by this page, kept so undo can put them back. */
  const deleted = useRef(new Map<NoteHandle, Deleted>());

  function find(id: string): { note: Note; file: string } | null {
    for (const v of project.current?.videos ?? []) {
      const note = v.notes.find((n) => n.id === id);
      if (note) return { note, file: v.file };
    }
    return null;
  }

  /** Delete the note, keeping everything needed to bring it back. */
  async function remove(handle: NoteHandle) {
    const found = find(handle.id);
    if (!found) throw new Error("it's already gone");
    const snapshot = found.note.snapshot ? await fetchAsDataUrl(`/snapshots/${handle.id}.png`) : undefined;
    await api.deleteNote(handle.id);
    deleted.current.set(handle, { ...found, snapshot });
    setActiveNote((active) => (active === handle.id ? null : active));
  }

  /** Put a note deleted by `remove` back. */
  async function restore(handle: NoteHandle) {
    const saved = deleted.current.get(handle);
    if (!saved) throw new Error("nothing to bring back");
    const note = await api.restoreNote(saved.file, saved.note, saved.snapshot);
    deleted.current.delete(handle);
    history.moved(handle, note.id);
    setActiveNote(note.id);
  }

  /** Save the open comment box as a note. */
  async function saveComment() {
    const player = videoRef.current;
    const image = imageRef.current;
    const comment = draft.comment;
    if (!comment || !video || saving) return;
    if (media === "image" ? !image : !player) return;
    setSaving(true);
    try {
      const text = comment.text.trim();
      let note: Note;
      // (The check above makes sure the picture or the player is there.)
      if (comment.kind === "frame" && image && media === "image") {
        // An area of the picture: the drawing, and no time.
        const snapshot = draft.shapes.length ? captureImage(image, draft.shapes) : undefined;
        note = await api.addNote({ file: video.file, kind: "frame", text, shapes: draft.shapes, snapshot });
        draft.clearShapes();
      } else if (comment.kind === "frame" && player && media === "audio") {
        // A moment: just the time.
        const t = frameAt(player.currentTime, fps) / fps;
        note = await api.addNote({ file: video.file, kind: "frame", t, text });
      } else if (comment.kind === "frame" && (player instanceof CompositionPlayable || player instanceof RemotionPlayable)) {
        // A frame of a live composition: save now; HyperFrames or Remotion draws the frame for the snapshot meanwhile.
        const frame = draft.shapesFrame ?? frameAt(player.currentTime, fps);
        const shapes = draft.shapesFrame === null || draft.shapesFrame === frame ? draft.shapes : [];
        note = await api.addNote({ file: video.file, kind: "frame", t: frame / fps, text, shapes });
        draft.clearShapes();
        const shown = player instanceof RemotionPlayable ? player.iframe : player.element;
        void attachCompositionFrame(note.id, video.file, frame, shapes, shown.clientWidth);
      } else if (comment.kind === "frame" && player instanceof HTMLVideoElement) {
        const frame = draft.shapesFrame ?? frameAt(player.currentTime, fps);
        const shapes = draft.shapesFrame === null || draft.shapesFrame === frame ? draft.shapes : [];
        // A video that won't load must not hold up the note: it still has its time and drawing.
        const snapshot = await captureFrame(player, frame, fps, shapes).catch((error) => {
          showToast(`Saved without a picture of the frame: ${errorMessage(error)}`);
          return undefined;
        });
        note = await api.addNote({ file: video.file, kind: "frame", t: frame / fps, text, shapes, snapshot });
        draft.clearShapes();
      } else if (comment.kind === "range") {
        if (!draft.range) return;
        note = await api.addNote({ file: video.file, kind: "range", start: draft.range.start, end: draft.range.end, text });
        draft.setRange(null);
      } else {
        note = await api.addNote({ file: video.file, kind: "video", text });
      }
      draft.setComment(null);
      setActiveNote(note.id);
      onSaved();

      const handle = history.freshHandle(note.id);
      history.record({ label: `add ${note.id}`, undo: () => remove(handle), redo: () => restore(handle) });
    } catch (error) {
      showToast(`Couldn't save the note: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  /** Have HyperFrames or Remotion draw a composition's frame, draw the note's shapes on it, and attach it to the note. */
  async function attachCompositionFrame(id: string, file: string, frame: number, shapes: Shape[], shownWidth: number) {
    try {
      const snapshot = await captureCompositionFrame(file, frame, fps, shapes, shownWidth);
      await api.attachSnapshot(id, snapshot);
    } catch (error) {
      if (find(id)) showToast(`No picture of the frame for ${id}: ${errorMessage(error)}`);
    }
  }

  /** Select a note and jump to it. */
  function openNote(note: Note) {
    setActiveNote(note.id);
    const player = videoRef.current;
    if (!player || !version) return;
    player.pause();
    const at = anchorFor(note, version.v);
    if (note.kind === "frame" && at.t !== undefined) seek(timeOfFrame(frameOf(at, fps), fps));
    else if (note.kind === "range" && at.start !== undefined) seek(at.start);
  }

  /** A range note was dragged on the timeline. Rejects if the server refused, so the bar can snap back. */
  async function moveRange(note: Note, start: number, end: number) {
    if (!version) return;
    const v = version.v;
    const before = anchorFor(note, v);
    setActiveNote(note.id);
    try {
      await api.moveRange(note.id, v, start, end);
    } catch (error) {
      showToast(`Couldn't move ${note.id}: ${errorMessage(error)}`);
      throw error;
    }
    if (before.start === undefined || before.end === undefined) return;
    const handle = history.handleFor(note.id);
    const [oldStart, oldEnd] = [before.start, before.end];
    history.record({
      label: `move ${note.id}`,
      undo: () => api.moveRange(handle.id, v, oldStart, oldEnd),
      redo: () => api.moveRange(handle.id, v, start, end),
    });
  }

  async function setStatus(note: Note, status: NoteStatus) {
    const before = note.status;
    try {
      await api.setStatus(note.id, status);
    } catch (error) {
      showToast(errorMessage(error));
      return;
    }
    const handle = history.handleFor(note.id);
    history.record({
      label: status === "open" ? `reopen ${note.id}` : `${note.id} ${status}`,
      undo: () => api.setStatus(handle.id, before),
      redo: () => api.setStatus(handle.id, status),
    });
  }

  /** Save new text for a note. Resolves to false if the server refused. */
  async function editText(note: Note, text: string): Promise<boolean> {
    const before = note.text;
    try {
      await api.editText(note.id, text);
    } catch (error) {
      showToast(`Couldn't save ${note.id}: ${errorMessage(error)}`);
      return false;
    }
    const handle = history.handleFor(note.id);
    history.record({
      label: `edit ${note.id}`,
      undo: () => api.editText(handle.id, before),
      redo: () => api.editText(handle.id, text),
    });
    return true;
  }

  async function deleteNote(note: Note) {
    const handle = history.handleFor(note.id);
    try {
      await remove(handle);
    } catch (error) {
      showToast(errorMessage(error));
      return;
    }
    history.record({ label: `delete ${note.id}`, undo: () => restore(handle), redo: () => remove(handle) });
    showToast(`Deleted ${note.id} · ${navigator.platform.startsWith("Mac") ? "⌘Z" : "Ctrl+Z"} to undo`);
  }

  return { saving, saveComment, openNote, moveRange, setStatus, editText, deleteNote };
}

/** Fetch a picture from this server as a `data:` URL. */
async function fetchAsDataUrl(url: string): Promise<string | undefined> {
  const response = await fetch(url);
  if (!response.ok) return undefined; // no picture: the note still comes back
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
