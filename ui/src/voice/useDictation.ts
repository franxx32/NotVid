import { useCallback, useEffect, useRef, useState } from "react";

// The browser's speech recognition (Chrome, Edge, Safari; not Firefox). TypeScript has no types for it.
// Chrome sends the audio to Google to turn it into text; Safari uses Apple's, on the Mac where it can.

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface RecognitionEvent {
  readonly results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

const Recognizer: RecognitionConstructor | undefined =
  (window as unknown as Record<string, RecognitionConstructor | undefined>).SpeechRecognition ??
  (window as unknown as Record<string, RecognitionConstructor | undefined>).webkitSpeechRecognition;

/** The browser can turn speech into text. */
export const canDictate = !!Recognizer;

/** What went wrong, in words, for the errors worth telling you about. */
const ERRORS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it for this page in the browser's site settings.",
  "service-not-allowed": "This browser doesn't allow speech recognition here.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition needs an internet connection in this browser.",
  "language-not-supported": "Speech recognition doesn't support your browser's language.",
};

/**
 * Speech to text, one listener at a time. `start(owner, onText)` calls `onText` with
 * everything said so far (final words plus the guess for the words still being said),
 * also for the last words that arrive just after `stop()`.
 * `owner` says who is listening, so each mic button knows if it's the one that's on.
 */
export function useDictation(showError: (message: string) => void) {
  const [owner, setOwner] = useState<string | null>(null);
  const current = useRef<{ recognition: Recognition; owner: string } | null>(null);

  const stop = useCallback((only?: string) => {
    const running = current.current;
    if (!running || (only !== undefined && running.owner !== only)) return;
    running.recognition.stop(); // the last words still arrive, then onend
    setOwner(null);
  }, []);

  const start = useCallback(
    (who: string, onText: (spoken: string) => void) => {
      if (!Recognizer) return;
      current.current?.recognition.abort();

      const recognition = new Recognizer();
      recognition.lang = navigator.language || "en-US";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        const spoken = Array.from(event.results, (result) => result[0].transcript).join("");
        onText(tidy(spoken));
      };
      recognition.onerror = (event) => {
        if (ERRORS[event.error]) showError(ERRORS[event.error]);
      };
      recognition.onend = () => {
        if (current.current?.recognition !== recognition) return;
        current.current = null;
        setOwner((now) => (now === who ? null : now));
      };

      current.current = { recognition, owner: who };
      setOwner(who);
      try {
        recognition.start();
      } catch {
        current.current = null;
        setOwner(null);
      }
    },
    [showError],
  );

  // Leaving the page: let go of the microphone.
  useEffect(() => () => current.current?.recognition.abort(), []);

  return { supported: canDictate, owner, start, stop };
}

export type Dictation = ReturnType<typeof useDictation>;

/** Text typed before, then what was said: "Logo too small" + "and blurry" → "Logo too small and blurry". */
export function withSpoken(before: string, spoken: string): string {
  if (!spoken) return before;
  if (!before.trim()) return spoken;
  return `${before.trimEnd()} ${spoken}`;
}

/** Collapse spaces and start with a capital letter. */
function tidy(spoken: string): string {
  const text = spoken.replace(/\s+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
