import { type RefObject, useEffect, useState } from "react";
import { clamp } from "../shared/dom";
import { loadSetting, saveSetting } from "../shared/storage";
import type { Playable } from "./playable";

/** Videos can be loud, so a first visit starts at half volume. */
const DEFAULT_VOLUME = 0.5;

/** The player's volume (0–1) and mute switch, remembered in this browser. */
export function useVolume(videoRef: RefObject<Playable | null>, src: string | null) {
  const [volume, setVolumeState] = useState(() => {
    const saved = Number.parseFloat(loadSetting("volume") ?? "");
    return Number.isFinite(saved) ? clamp(saved, 0, 1) : DEFAULT_VOLUME;
  });
  const [muted, setMutedState] = useState(() => loadSetting("muted") === "1");

  // A new video (or a new version of it) starts at the browser's full volume, so set it each time.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = muted;
  }, [videoRef, src, volume, muted]);

  function setVolume(value: number) {
    const next = clamp(value, 0, 1);
    setVolumeState(next);
    saveSetting("volume", String(next));
    // Dragging the slider up un-mutes, like most players.
    if (next > 0 && muted) setMuted(false);
  }

  function setMuted(value: boolean) {
    setMutedState(value);
    saveSetting("muted", value ? "1" : "0");
  }

  /** Un-muting at volume 0 would stay silent, so it goes back to the default volume. */
  function toggleMute() {
    if (muted || volume === 0) {
      setMuted(false);
      if (volume === 0) setVolume(DEFAULT_VOLUME);
    } else setMuted(true);
  }

  return { volume, silent: muted || volume === 0, setVolume, toggleMute };
}
