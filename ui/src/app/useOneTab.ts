import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps one NotVid tab live at a time: the newest one.
 *
 * Every `notvid` run opens a tab, so they pile up. Each tab holds a
 * live connection (/api/events) and its video's download open, and Chrome
 * allows only 6 connections to one address: with 5 tabs open the newest
 * video stalls until the others are closed.
 *
 * So a tab says "claim" on a BroadcastChannel when it opens, and every other
 * tab of the same address steps aside (`away`): it lets go of its connections,
 * and closes itself if the browser allows that. **Use this tab** claims again.
 */
export function useOneTab() {
  const [away, setAway] = useState(false);
  const id = useRef(newId());
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return; // very old browser: every tab stays live
    const tabs = new BroadcastChannel("notvid.tabs");
    channel.current = tabs;
    tabs.onmessage = (event: MessageEvent<Claim>) => {
      if (event.data?.type === "claim" && event.data.id !== id.current) setAway(true);
    };
    tabs.postMessage(claim(id.current));
    return () => {
      tabs.close();
      channel.current = null;
    };
  }, []);

  /** Make this tab the live one again; the others step aside. */
  const takeOver = useCallback(() => {
    channel.current?.postMessage(claim(id.current));
    setAway(false);
  }, []);

  return { away, takeOver };
}

/**
 * Close this tab. Browsers only allow it for a tab that was opened by a script
 * or by another program (`notvid` opens it) and hasn't moved to another page,
 * so it can fail; then the tab stays, showing that NotVid is open elsewhere.
 */
export function tryToCloseTab() {
  window.close();
}

interface Claim {
  type: "claim";
  id: string;
}

function claim(id: string): Claim {
  return { type: "claim", id };
}

function newId(): string {
  return typeof crypto.randomUUID === "function" ? crypto.randomUUID() : String(Math.random());
}
