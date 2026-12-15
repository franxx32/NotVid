import { useEffect, useRef } from "react";
import { type Tool, TOOL_KEYS } from "../drawing/tools";
import { isTypingIn } from "../shared/dom";

export interface ShortcutActions {
  /** Shortcuts are off (e.g. while the send dialog is open). */
  disabled: boolean;
  fps: number;
  togglePlay: () => void;
  step: (frames: number) => void;
  openComment: () => void;
  /** Delete/Backspace: the selected shape, else the selected note; `null` when neither. */
  deleteSelected: (() => void) | null;
  escape: () => void;
  chooseTool: (tool: Tool) => void;
  undo: () => void;
  redo: () => void;
  send: () => void;
  /** Shift+> faster, Shift+< slower. */
  changeSpeed: (direction: 1 | -1) => void;
  /** + zoom the timeline in, − out, 0 back to the whole video. */
  zoomTimeline: (direction: 1 | -1 | 0) => void;
}

/**
 * | Key            | Does                         |
 * |----------------|------------------------------|
 * | Space          | play / pause                 |
 * | ← / →          | one frame back / forward     |
 * | Shift + ← / →  | one second back / forward    |
 * | C              | comment                      |
 * | Shift+> / <    | play faster / slower         |
 * | + / − / 0      | zoom the timeline in / out / to the whole video |
 * | Hold R         | speak a note (voice/useHoldToTalk.ts) |
 * | V P O M A      | select, pen, circle, rect, arrow |
 * | Delete         | remove the selected shape, else the selected note |
 * | Esc            | discard / back to the pen    |
 * | ⌘Z / Ctrl+Z    | undo (a shape while drawing, else the last change to a note) |
 * | ⌘⇧Z / Ctrl+Y   | redo                         |
 * | ⌘↵             | send to agent                |
 */
export function useKeyboardShortcuts(actions: ShortcutActions) {
  // The listener is added once; it always calls the latest actions through this ref.
  const latest = useRef(actions);
  latest.current = actions;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleKey(event, latest.current);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

function handleKey(event: KeyboardEvent, actions: ShortcutActions) {
  if (actions.disabled || isTypingIn(event.target)) return;
  const key = event.key.toLowerCase();
  const withCommand = event.metaKey || event.ctrlKey;

  if (withCommand && event.key === "Enter") {
    event.preventDefault();
    actions.send();
    return;
  }
  if (withCommand && key === "z") {
    event.preventDefault();
    if (event.shiftKey) actions.redo();
    else actions.undo();
    return;
  }
  if (event.ctrlKey && !event.metaKey && key === "y") {
    event.preventDefault();
    actions.redo();
    return;
  }
  if (withCommand || event.altKey) return; // leave the browser's own shortcuts alone

  if (event.key === " ") {
    event.preventDefault();
    actions.togglePlay();
  } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    const direction = event.key === "ArrowLeft" ? -1 : 1;
    actions.step(event.shiftKey ? direction * Math.round(actions.fps) : direction);
  } else if (speedKey(event)) {
    event.preventDefault();
    actions.changeSpeed(speedKey(event)!);
  } else if (zoomKey(event)) {
    event.preventDefault();
    actions.zoomTimeline(zoomKey(event)!);
  } else if (event.key === "0" || event.code === "Digit0") {
    actions.zoomTimeline(0);
  } else if (key === "c") {
    event.preventDefault();
    actions.openComment();
  } else if ((event.key === "Delete" || event.key === "Backspace") && actions.deleteSelected) {
    event.preventDefault();
    actions.deleteSelected();
  } else if (event.key === "Escape") {
    actions.escape();
  } else if (TOOL_KEYS[key]) {
    actions.chooseTool(TOOL_KEYS[key]);
  }
}

// Speed and zoom keys also go by the key's place on the keyboard (`code`), so they work
// in layouts where Shift+. isn't ">" (Ukrainian, Russian…).

/** Shift+> → 1 (faster), Shift+< → -1 (slower), else null. */
function speedKey(event: KeyboardEvent): 1 | -1 | null {
  if (event.key === ">" || (event.shiftKey && event.code === "Period")) return 1;
  if (event.key === "<" || (event.shiftKey && event.code === "Comma")) return -1;
  return null;
}

/** + or = → 1 (zoom in), − → -1 (zoom out), else null. */
function zoomKey(event: KeyboardEvent): 1 | -1 | null {
  if (event.key === "+" || event.key === "=" || event.code === "Equal" || event.code === "NumpadAdd") return 1;
  if (event.key === "-" || event.key === "_" || event.code === "Minus" || event.code === "NumpadSubtract") return -1;
  return null;
}
