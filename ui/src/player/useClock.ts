import { type RefObject, useEffect, useState } from "react";

/**
 * What the <video> is doing: current time, playing or not, length and picture size.
 * The time updates on every frame shown, using `requestVideoFrameCallback`
 * where the browser has it (much more often than the `timeupdate` event).
 */
export function useClock(ref: RefObject<HTMLVideoElement | null>, src: string) {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let handle = 0;
    let stopped = false;
    /** Start time of the frame on screen, from the browser's frame callback. */
    let shown: number | null = null;
    const hasRVFC = typeof (v as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback === "function";
    const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
      shown = meta.mediaTime;
      setT(meta.mediaTime);
      if (!stopped) handle = v.requestVideoFrameCallback(onFrame);
    };
    if (hasRVFC) handle = v.requestVideoFrameCallback(onFrame);

    const sync = () => setT(v.currentTime);
    const onPlay = () => setPlaying(true);
    // When playback pauses, currentTime can already be a frame past the picture on
    // screen. Seek to the frame you are actually looking at, so notes land on it.
    const onPause = () => {
      setPlaying(false);
      if (shown !== null && Math.abs(v.currentTime - shown) > 0.002 && !v.seeking) v.currentTime = shown + 0.001;
      else sync();
    };
    const onMeta = () => {
      setDuration(v.duration || 0);
      if (v.videoWidth) setSize({ w: v.videoWidth, h: v.videoHeight });
      sync();
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("seeked", sync);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("durationchange", onMeta);
    if (!hasRVFC) v.addEventListener("timeupdate", sync);
    setT(0);
    setPlaying(false);
    return () => {
      stopped = true;
      if (hasRVFC) v.cancelVideoFrameCallback(handle);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("seeked", sync);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("durationchange", onMeta);
      v.removeEventListener("timeupdate", sync);
    };
  }, [ref, src]);

  return { t, playing, duration, size };
}
