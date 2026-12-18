import { type RefObject, useEffect, useRef, useState } from "react";
import { loadSetting, saveSetting } from "../shared/storage";
import type { Playable } from "./playable";

/** Playback speeds to choose from, like YouTube's, up to 2.5×. */
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];

/** `1.5` → `1.5×` */
export const speedLabel = (speed: number) => `${speed}×`;

/** The player's playback speed, remembered in this browser. */
export function useSpeed(videoRef: RefObject<Playable | null>, src: string | null) {
  const [speed, setSpeedState] = useState(() => {
    const saved = Number.parseFloat(loadSetting("speed") ?? "");
    return SPEEDS.includes(saved) ? saved : 1;
  });
  // Several key presses can come before the next render: each steps from the one before.
  const latest = useRef(speed);

  // Loading a new file resets the speed to `defaultPlaybackRate`, so set both, each time.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.defaultPlaybackRate = speed;
    video.playbackRate = speed;
  }, [videoRef, src, speed]);

  function setSpeed(value: number) {
    latest.current = value;
    setSpeedState(value);
    saveSetting("speed", String(value));
  }

  /** One step up (`+1`) or down (`-1`) the list; returns the new speed. */
  function stepSpeed(direction: 1 | -1): number {
    const index = SPEEDS.indexOf(latest.current);
    const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, index + direction))];
    setSpeed(next);
    return next;
  }

  return { speed, setSpeed, stepSpeed };
}
