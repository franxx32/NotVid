import { type Dispatch, type RefObject, type SetStateAction, useState } from "react";
import { api, errorMessage } from "../api/client";
import type { Note, NoteStatus, Version, Video } from "../api/types";
import { captureFrame } from "../drawing/snapshot";
import { frameAt, timeOfFrame } from "../model/frames";
import { anchorFor, frameOf } from "../model/notes";
import type { Draft } from "./useDraft";

interface Options {
  video: Video | null;
  version: Version | undefined;
  fps: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  draft: Draft;
  seek: (time: number) => void;
  setActiveNote: Dispatch<SetStateAction<string | null>>;
  showToast: (message: string) => void;
  /** Called after a note is saved. */
  onSaved: () => void;
}

/** Saving, opening, moving and deleting notes. Errors show as a toast. */
export function useNoteActions(options: Options) {
  const { video, version, fps, videoRef, draft, seek, setActiveNote, showToast, onSaved } = options;
  const [saving, setSaving] = useState(false);

  /** Save the open comment box as a note. */
  async function saveComment() {
    const player = videoRef.current;
    const comment = draft.comment;
    if (!comment || !video || !player || saving) return;
    setSaving(true);
    try {
      const text = comment.text.trim();
      let note: Note;
      if (comment.kind === "frame") {
        const frame = draft.shapesFrame ?? frameAt(player.currentTime, fps);
        const shapes = draft.shapesFrame === null || draft.shapesFrame === frame ? draft.shapes : [];
        const snapshot = await captureFrame(player, frame, fps, shapes);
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
    } catch (error) {
      showToast(`Couldn't save the note: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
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
    setActiveNote(note.id);
    try {
      await api.moveRange(note.id, version.v, start, end);
    } catch (error) {
      showToast(`Couldn't move ${note.id}: ${errorMessage(error)}`);
      throw error;
    }
  }

  async function setStatus(note: Note, status: NoteStatus) {
    try {
      await api.setStatus(note.id, status);
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  /** Save new text for a note. Resolves to false if the server refused. */
  async function editText(note: Note, text: string): Promise<boolean> {
    try {
      await api.editText(note.id, text);
      return true;
    } catch (error) {
      showToast(`Couldn't save ${note.id}: ${errorMessage(error)}`);
      return false;
    }
  }

  async function deleteNote(note: Note) {
    try {
      await api.deleteNote(note.id);
      setActiveNote((active) => (active === note.id ? null : active));
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  return { saving, saveComment, openNote, moveRange, setStatus, editText, deleteNote };
}
