import { useCallback, useEffect, useRef, useState } from "react";
import { seekAndWait } from "../shared/dom";
import { STRIP_HEIGHT } from "./sizes";

interface Store {
  /** Grabbed frames: time in seconds → JPEG data URL. */
  images: Map<number, string>;
  /** The same times, sorted, to find the nearest one. */
  times: number[];
  /** Times still to grab, most wanted first. */
  queue: number[];
  /** Wakes the grabber when the queue was empty. */
  wake: (() => void) | null;
}

/** After a failed load: wait this long before trying again, a step further each time it fails in a row. */
const RETRY_MS = [500, 1000, 2000, 5000, 10_000, 30_000];

const emptyStore = (): Store => ({ images: new Map(), times: [], queue: [], wake: null });

/**
 * Frames of the video for the strip, as JPEG data URLs, grabbed one at a time with a hidden <video>.
 * The timeline asks for the times it shows (`request`); every frame is kept, so zooming back out
 * or scrolling back shows them at once, and `nearest` fills a gap with the closest frame so far.
 * If the video fails to load (NotVid was restarting, say), it is loaded again after a while.
 */
export function useThumbnails(src: string | null, duration: number, aspect: number) {
  const store = useRef<Store>(emptyStore());
  /** The times asked for last. A new store starts with them: the timeline asks again only when they change. */
  const wanted = useRef<number[]>([]);
  // Bumped after each grab, to redraw the strip.
  const [, setGrabbed] = useState(0);

  useEffect(() => {
    const s = emptyStore();
    s.queue = [...wanted.current];
    store.current = s;
    setGrabbed((n) => n + 1);
    if (!src || !duration) return;
    let stopped = false;
    let failures = 0;
    let retry = 0;

    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const canvas = document.createElement("canvas");
    canvas.height = STRIP_HEIGHT * 2; // 2× for sharp thumbnails on retina screens
    canvas.width = Math.round(STRIP_HEIGHT * 2 * aspect);
    const context = canvas.getContext("2d");

    const grabAll = async () => {
      while (!stopped && context) {
        const time = s.queue[0];
        if (time === undefined) {
          await new Promise<void>((resolve) => (s.wake = resolve));
          continue;
        }
        if (!s.images.has(time)) {
          // At the back of the queue meanwhile: if this frame fails, the others go first next time.
          s.queue = [...s.queue.slice(1), time];
          await seekAndWait(video, Math.max(0, Math.min(duration - 0.05, time)));
          if (stopped) return;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          s.images.set(time, canvas.toDataURL("image/jpeg", 0.7));
          s.times.splice(insertionIndex(s.times, time), 0, time);
          failures = 0;
          setGrabbed((n) => n + 1);
        }
        // `request` may have put a new queue in place by now, so look for the time in it.
        s.queue = s.queue.filter((other) => other !== time);
      }
    };

    /** Load the video and grab frames until something fails; then do it all again a bit later. */
    const run = async () => {
      try {
        await loadFirstFrame(video, src);
        if (!stopped) await grabAll();
      } catch {
        if (stopped) return;
        retry = window.setTimeout(() => void run(), RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
      }
    };
    void run();

    return () => {
      stopped = true;
      window.clearTimeout(retry);
      s.wake?.();
      video.removeAttribute("src");
      video.load(); // stops the download
    };
  }, [src, duration, aspect]);

  /** Grab these times next (in this order), in place of what was asked before. */
  const request = useCallback((times: number[]) => {
    const s = store.current;
    wanted.current = times;
    s.queue = times.filter((time) => !s.images.has(time));
    if (s.queue.length && s.wake) {
      s.wake();
      s.wake = null;
    }
  }, []);

  /** The frame grabbed closest to `time`, or undefined before the first one. */
  const nearest = useCallback((time: number): string | undefined => {
    const { images, times } = store.current;
    const exact = images.get(time);
    if (exact || !times.length) return exact;
    const i = insertionIndex(times, time);
    const before = times[i - 1];
    const after = times[i];
    const best = after === undefined || (before !== undefined && time - before <= after - time) ? before : after;
    return images.get(best);
  }, []);

  return { request, nearest };
}

/** Load `src` from the start, and wait until its first frame can be drawn. Rejects if it can't be loaded. */
function loadFirstFrame(video: HTMLVideoElement, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      settle();
    };
    const onLoaded = () => finish(resolve);
    const onError = () => finish(() => reject(new Error("the video didn't load")));
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
    video.src = src; // setting it, even to the same address, loads it again
  });
}

/** Where `value` goes in the sorted list `sorted`. */
function insertionIndex(sorted: number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}
