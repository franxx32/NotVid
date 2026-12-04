/** A mic for one text box: whether it's listening, and how to switch it on or off. `null` where the browser can't do speech. */
export type Mic = { listening: boolean; toggle: () => void } | null;

/** Click to talk into the text box, click again to stop. Red while listening. */
export function MicButton({ mic, holdKey = true }: { mic: Mic; holdKey?: boolean }) {
  if (!mic) return null;
  const title = mic.listening ? "Stop listening" : `Speak your note${holdKey ? " (or hold R)" : ""}`;
  return (
    <button
      type="button"
      className={`mic${mic.listening ? " listening" : ""}`}
      title={title}
      aria-pressed={mic.listening}
      // Keep the focus (and the cursor) in the text box.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        mic.toggle();
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
      {mic.listening && <span>Listening…</span>}
    </button>
  );
}
