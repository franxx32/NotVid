import { type RefObject, useEffect, useState } from "react";
import type { Playable } from "./playable";

/**
 * What the <video> (or composition player) is doing: current time, playing or not, length and picture size.
 * The time updates on every frame shown, using `requestVideoFrameCallback`
 * where the browser has it (much more often than the `timeupdate` event).
 * A sound has no frames to call back on (`hasFrames` false): then the time is
 * read on every screen refresh while it plays.
 */
export function useClock(ref: RefObject<Playable | null>, src: string, hasFrames = true) {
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
    const video = v instanceof HTMLVideoElement ? v : null;
    const hasRVFC = hasFrames && !!video && typeof video.requestVideoFrameCallback === "function";
    /** Without frame callbacks: read the time on each screen refresh while playing. */
    let refresh = 0;
    const followWhilePlaying = () => {
      setT(v.currentTime);
      if (!v.paused && !stopped) refresh = requestAnimationFrame(followWhilePlaying);
    };
    const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
      shown = meta.mediaTime;
      setT(meta.mediaTime);
      if (!stopped) handle = video!.requestVideoFrameCallback(onFrame);
    };
    if (hasRVFC) handle = video!.requestVideoFrameCallback(onFrame);

    const sync = () => setT(v.currentTime);
    const onPlay = () => {
      setPlaying(true);
      if (!hasRVFC) {
        cancelAnimationFrame(refresh);
        refresh = requestAnimationFrame(followWhilePlaying);
      }
    };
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
      if (hasRVFC) video!.cancelVideoFrameCallback(handle);
      cancelAnimationFrame(refresh);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("seeked", sync);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("durationchange", onMeta);
      v.removeEventListener("timeupdate", sync);
    };
  }, [ref, src, hasFrames]);

  return { t, playing, duration, size };
}
