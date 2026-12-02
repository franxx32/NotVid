import { useCallback, useEffect, useRef, useState } from "react";
import { api, NotSignedInError } from "./client";
import type { ServerState } from "./types";

/**
 * The server's state, kept fresh: the server sends a `changed` event
 * (server-sent events on /api/events) whenever the notes change.
 *
 * - `connected` goes false when notvid stops; the page reconnects by itself.
 * - `notSignedIn` is true when this tab wasn't opened from the CLI's link.
 */
export function useServerState() {
  const [state, setState] = useState<ServerState | null>(null);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notSignedIn, setNotSignedIn] = useState(false);
  const loading = useRef(false);

  const reload = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      setState(await api.getState());
      setError(null);
      setNotSignedIn(false);
    } catch (e) {
      if (e instanceof NotSignedInError) setNotSignedIn(true);
      else setError(String(e));
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    void reload();
    const events = new EventSource("/api/events");
    events.addEventListener("hello", () => {
      setConnected(true);
      void reload();
    });
    events.addEventListener("changed", () => void reload());
    events.onerror = () => {
      setConnected(false);
      void reload(); // tells "notvid stopped" apart from "not signed in"
    };
    return () => events.close();
  }, [reload]);

  return { state, connected, error, notSignedIn };
}
