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
  /** Delete/Backspace; `null` when no shape is selected. */
  deleteSelectedShape: (() => void) | null;
  escape: () => void;
  chooseTool: (tool: Tool) => void;
  undo: () => void;
  send: () => void;
}

/**
 * | Key            | Does                         |
 * |----------------|------------------------------|
 * | Space          | play / pause                 |
 * | ← / →          | one frame back / forward     |
 * | Shift + ← / →  | one second back / forward    |
 * | C              | comment                      |
 * | Hold R         | speak a note (voice/useHoldToTalk.ts) |
 * | V P O M A      | select, pen, circle, rect, arrow |
 * | Delete         | remove the selected shape    |
 * | Esc            | discard / back to the pen    |
 * | ⌘Z             | undo the last shape          |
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
    actions.undo();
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
  } else if (key === "c") {
    event.preventDefault();
    actions.openComment();
  } else if ((event.key === "Delete" || event.key === "Backspace") && actions.deleteSelectedShape) {
    event.preventDefault();
    actions.deleteSelectedShape();
  } else if (event.key === "Escape") {
    actions.escape();
  } else if (TOOL_KEYS[key]) {
    actions.chooseTool(TOOL_KEYS[key]);
  }
}
