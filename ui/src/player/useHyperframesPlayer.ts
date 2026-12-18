import { useEffect, useState } from "react";

/** HyperFrames' player, copied into the build by vite.config.ts. Loading it defines <hyperframes-player>. */
const PLAYER_SCRIPT = "/hyperframes/hyperframes-player.global.js";
const ELEMENT = "hyperframes-player";

let loading: Promise<void> | null = null;

function loadPlayer(): Promise<void> {
  if (customElements.get(ELEMENT)) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PLAYER_SCRIPT;
    script.onload = () => customElements.whenDefined(ELEMENT).then(() => resolve());
    script.onerror = () => {
      loading = null; // let a later composition try again
      script.remove();
      reject(new Error("couldn't load the HyperFrames player"));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Is HyperFrames' player ready to use? It's loaded the first time a composition is opened
 * (`wanted`), not with the page: most reviews are of files. Until it's defined, the page shows
 * no player, so nothing sets properties on an element that isn't one yet.
 */
export function useHyperframesPlayer(wanted: boolean): { ready: boolean; error: string | null } {
  const [ready, setReady] = useState(() => !!customElements.get(ELEMENT));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted || ready) return;
    let current = true;
    loadPlayer().then(
      () => current && setReady(true),
      (failure: Error) => current && setError(failure.message),
    );
    return () => {
      current = false;
    };
  }, [wanted, ready]);
  return { ready, error };
}
