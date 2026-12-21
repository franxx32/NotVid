import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "./client";
import type { ServerState } from "./types";

/**
 * The server's state, kept fresh: the server sends a `changed` event
 * (server-sent events on /api/events) whenever the notes change.
 *
 * - `connected` goes false when notvid stops; the page reconnects by itself.
 * - `live` false (another tab took over, see app/useOneTab.ts) closes the
 *   connection, so it doesn't use one of the browser's few connections.
 */
export function useServerState(live = true) {
  const [state, setState] = useState<ServerState | null>(null);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(false);
  /** Something changed while loading: what is on its way may be too old, so load once more. */
  const loadAgain = useRef(false);

  const reload = useCallback(async () => {
    if (loading.current) {
      loadAgain.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        loadAgain.current = false;
        setState(await api.getState());
        setError(null);
      } while (loadAgain.current);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    if (!live) return;
    void reload();
    const events = new EventSource("/api/events");
    events.addEventListener("hello", () => {
      setConnected(true);
      void reload();
    });
    events.addEventListener("changed", () => void reload());
    events.onerror = () => {
      setConnected(false);
      void reload();
    };
    return () => events.close();
  }, [reload, live]);

  return { state, connected, error };
}
