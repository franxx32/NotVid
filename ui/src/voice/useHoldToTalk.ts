import { useEffect, useRef } from "react";
import { isTypingIn } from "../shared/dom";

/** The key you hold while you speak a note. */
export const TALK_KEY = "r";

interface Options {
  enabled: boolean;
  onStart: () => void;
  onEnd: () => void;
}

/**
 * Hold R to talk: `onStart` when it goes down, `onEnd` when it comes up (or the window loses focus).
 * A comment box opens and takes the focus while R is held, so the key's repeats are kept
 * from typing "rrrr" into it.
 */
export function useHoldToTalk(options: Options) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    let holding = false;
    const isTalkKey = (event: KeyboardEvent) => event.key.toLowerCase() === TALK_KEY && !event.metaKey && !event.ctrlKey && !event.altKey;

    const end = () => {
      if (!holding) return;
      holding = false;
      latest.current.onEnd();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTalkKey(event)) return;
      if (holding) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // In a text box R is just a letter.
      if (event.repeat || !latest.current.enabled || isTypingIn(event.target)) return;
      event.preventDefault();
      holding = true;
      latest.current.onStart();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (holding && event.key.toLowerCase() === TALK_KEY) {
        event.preventDefault();
        end();
      }
    };

    // Capture phase: before the comment box sees the key.
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", end);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", end);
    };
  }, []);
}
