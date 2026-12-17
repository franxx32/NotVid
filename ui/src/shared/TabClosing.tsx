import { useEffect, useState } from "react";
import { tryToCloseTab } from "../app/useOneTab";

/** Seconds before the tab closes after "Send to agent" or "Done". */
const CLOSE_AFTER_SECONDS = 3;

/**
 * "This tab closes in 3 s", counting down, with **Keep open**; then the tab closes.
 * Used once a round is sent or the review is finished: the agent opens a new
 * tab with its next render, so this one would only pile up.
 *
 * The countdown starts when this appears and stops if it goes away.
 * `afterwards` is shown instead once you keep the tab, or if the browser
 * doesn't let the page close itself.
 */
export function TabClosing({ afterwards }: { afterwards?: React.ReactNode }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(CLOSE_AFTER_SECONDS); // null: kept open
  const [couldNotClose, setCouldNotClose] = useState(false);

  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft > 0) {
      const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
      return () => clearTimeout(timer);
    }
    tryToCloseTab();
    // Still here a moment later: the browser said no.
    const timer = setTimeout(() => setCouldNotClose(true), 300);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  if (secondsLeft === null || couldNotClose) return afterwards ? <p className="lead">{afterwards}</p> : null;
  return (
    <p className="lead tab-closing">
      <span>
        This tab closes in <b className="mono">{secondsLeft}</b>…
      </span>
      <button className="ghost small" onClick={() => setSecondsLeft(null)}>
        Keep open
      </button>
    </p>
  );
}
