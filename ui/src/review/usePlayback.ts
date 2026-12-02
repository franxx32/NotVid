import { type RefObject, useCallback } from "react";
import { frameAt, lastFrame, timeOfFrame } from "../model/frames";
import { clamp } from "../shared/dom";

/** Play, pause, seek and step frames on the <video>. */
export function usePlayback(videoRef: RefObject<HTMLVideoElement | null>, fps: number) {
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    if (video.ended) video.currentTime = 0;
    void video.play();
  }, [videoRef]);

  const pause = useCallback(() => videoRef.current?.pause(), [videoRef]);

  const seek = useCallback(
    (time: number) => {
      const video = videoRef.current;
      if (video) video.currentTime = clamp(time, 0, video.duration || time);
    },
    [videoRef],
  );

  /** Pause and move `frames` frames forward (negative: back). */
  const step = useCallback(
    (frames: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.pause();
      const target = clamp(frameAt(video.currentTime, fps) + frames, 0, lastFrame(video.duration || 0, fps));
      seek(timeOfFrame(target, fps));
    },
    [videoRef, fps, seek],
  );

  return { togglePlay, pause, seek, step };
}
