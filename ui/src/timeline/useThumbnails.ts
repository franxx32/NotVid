import { useEffect, useState } from "react";
import { seekAndWait } from "../shared/dom";
import { STRIP_HEIGHT } from "./sizes";

/**
 * `count` frames spread across the video, as JPEG data URLs, for the strip.
 * Grabbed one by one with a hidden <video>, so they appear as they're ready.
 */
export function useThumbnails(src: string | null, duration: number, count: number, aspect: number) {
  const [thumbnails, setThumbnails] = useState<string[]>([]);

  useEffect(() => {
    setThumbnails([]);
    if (!src || !duration || count < 1) return;
    let cancelled = false;

    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.src = src;
    const canvas = document.createElement("canvas");
    canvas.height = STRIP_HEIGHT * 2; // 2× for sharp thumbnails on retina screens
    canvas.width = Math.round(STRIP_HEIGHT * 2 * aspect);
    const context = canvas.getContext("2d");

    const grabAll = async () => {
      const grabbed: string[] = [];
      for (let i = 0; i < count && !cancelled; i++) {
        const middleOfSlot = ((i + 0.5) / count) * duration;
        await seekAndWait(video, Math.min(duration - 0.05, middleOfSlot));
        if (cancelled || !context) return;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        grabbed.push(canvas.toDataURL("image/jpeg", 0.7));
        setThumbnails([...grabbed]);
      }
    };
    video.addEventListener("loadeddata", () => void grabAll(), { once: true });

    return () => {
      cancelled = true;
      video.removeAttribute("src");
      video.load(); // stops the download
    };
  }, [src, duration, count, aspect]);

  return thumbnails;
}

/** `value`, but only after it has stopped changing for `ms` milliseconds. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
