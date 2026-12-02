import { useState } from "react";

// Small per-browser preferences (last video, theme, Resolved switch).
// localStorage can throw (private windows, blocked storage), so every access is guarded.

const PREFIX = "notvid.";

export function loadSetting(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function saveSetting(key: string, value: string) {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Not saved; the page still works.
  }
}

/** An on/off setting that is remembered in this browser. */
export function useSavedFlag(key: string) {
  const [on, setOn] = useState(() => loadSetting(key) === "1");
  const set = (value: boolean) => {
    setOn(value);
    saveSetting(key, value ? "1" : "0");
  };
  return [on, set] as const;
}
