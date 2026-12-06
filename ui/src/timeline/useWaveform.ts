import { useEffect, useState } from "react";

/** How many peaks a waveform has: plenty for any timeline width. */
const PEAK_COUNT = 1200;

/** Waveforms already worked out, by URL (each URL is one version of one file). */
const cache = new Map<string, Float32Array>();

/**
 * The loudness of a sound across its length: `PEAK_COUNT` values from 0 to 1,
 * the loudest sample in each slice. `null` while it's being worked out, or if
 * the browser can't decode the file (it may still play it).
 */
export function useWaveform(src: string | null): Float32Array | null {
  const [peaks, setPeaks] = useState<Float32Array | null>(() => (src ? (cache.get(src) ?? null) : null));

  useEffect(() => {
    if (!src) {
      setPeaks(null);
      return;
    }
    const cached = cache.get(src);
    setPeaks(cached ?? null);
    if (cached) return;

    let cancelled = false;
    loadPeaks(src)
      .then((loaded) => {
        cache.set(src, loaded);
        if (!cancelled) setPeaks(loaded);
      })
      .catch(() => {
        // Not decodable here: the strip stays plain. Playback doesn't depend on it.
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  return peaks;
}

async function loadPeaks(src: string): Promise<Float32Array> {
  const response = await fetch(src);
  if (!response.ok) throw new Error(response.statusText);
  const bytes = await response.arrayBuffer();
  // An offline context decodes without touching the speakers. Its own length doesn't matter.
  const context = new OfflineAudioContext(1, 1, 44100);
  const audio = await context.decodeAudioData(bytes);
  return peaksOf(audio, PEAK_COUNT);
}

/** The loudest sample (of any channel) in each of `count` equal slices, scaled so the loudest is 1. */
export function peaksOf(audio: AudioBuffer, count: number): Float32Array {
  const peaks = new Float32Array(count);
  const perSlice = Math.max(1, Math.floor(audio.length / count));
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let slice = 0; slice < count; slice++) {
      const start = slice * perSlice;
      const end = Math.min(samples.length, start + perSlice);
      let loudest = peaks[slice];
      for (let i = start; i < end; i++) {
        const value = Math.abs(samples[i]);
        if (value > loudest) loudest = value;
      }
      peaks[slice] = loudest;
    }
  }
  const max = peaks.reduce((a, b) => Math.max(a, b), 0);
  if (max > 0) for (let i = 0; i < count; i++) peaks[i] /= max;
  return peaks;
}
