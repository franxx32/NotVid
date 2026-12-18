import { type RefObject, useCallback } from "react";
import { frameAt, lastFrame, timeOfFrame } from "../model/frames";
import { clamp } from "../shared/dom";
import type { Playable } from "../player/playable";

/** Play, pause, seek and step frames on the <video> or composition player. */
export function usePlayback(videoRef: RefObject<Playable | null>, fps: number) {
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

  /** Jump `seconds` forward (negative: back) without pausing: the ±1/3/5/10 s buttons. */
  const skipBy = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (video) seek(video.currentTime + seconds);
    },
    [videoRef, seek],
  );

  return { togglePlay, pause, seek, step, skipBy };
}
