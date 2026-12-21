// Small browser helpers.

const NOT_TEXT_INPUTS = new Set(["range", "checkbox", "radio", "button"]);

/** Is the user typing in a text field? Keyboard shortcuts stay quiet then. */
export function isTypingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TEXT_INPUTS.has(target.type); // a slider or checkbox isn't typing
  return target.tagName === "TEXTAREA" || target.isContentEditable;
}

/** Ignore the click that follows this pointer press (e.g. so it doesn't also start playback). */
export function swallowNextClick() {
  const swallow = (click: MouseEvent) => {
    click.stopPropagation();
    click.preventDefault();
  };
  document.addEventListener("click", swallow, { capture: true, once: true });
  // If no click follows (the press turned into a drag), stop listening.
  window.setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 600);
}

/** How long a seek may take before we give up on it. */
const SEEK_TIMEOUT_MS = 10_000;

/**
 * Set `video.currentTime` and wait until the browser has that frame ready.
 * Rejects if the video fails to load or takes too long (the server may have stopped).
 */
export function seekAndWait(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      if (error) reject(error);
      else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error("the video stopped loading"));
    const timer = window.setTimeout(() => finish(new Error("the video took too long to load")), SEEK_TIMEOUT_MS);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    if (video.error) onError();
    else video.currentTime = time;
  });
}

/** Keep `value` between `min` and `max`. */
export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
