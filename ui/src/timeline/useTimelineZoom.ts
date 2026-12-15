import { useCallback, useEffect, useMemo, useState } from "react";
import { clamp } from "../shared/dom";

/** Zoomed all the way in, the timeline shows this many seconds. */
export const MIN_VISIBLE_SECONDS = 1;
/** One click on − / +, or one key press. */
export const ZOOM_STEP = 1.5;

/**
 * The part of the video the timeline shows, as fractions of the duration (0–1):
 * `zoom` 1 shows it all; 4 shows a quarter, starting at `start`.
 */
export interface TimelineWindow {
  zoom: number;
  start: number;
}

/**
 * Zoom and scroll of the timeline. Kept by the review screen, so keys can zoom too;
 * goes back to the whole video when another file is picked.
 */
export function useTimelineZoom(duration: number, file: string | null) {
  const [saved, setSaved] = useState<TimelineWindow>({ zoom: 1, start: 0 });
  useEffect(() => setSaved({ zoom: 1, start: 0 }), [file]);

  const maxZoom = Math.max(1, duration / MIN_VISIBLE_SECONDS);
  const fit = useCallback((zoom: number, start: number): TimelineWindow => {
    const z = clamp(zoom, 1, maxZoom);
    return { zoom: z, start: clamp(start, 0, 1 - 1 / z) };
  }, [maxZoom]);
  // A shorter new version may leave the saved window out of range: clamp it on the way out.
  const view = fit(saved.zoom, saved.start);
  const span = 1 / view.zoom;

  /** Zoom by `factor`, keeping `anchor` (a fraction of the video) where it is on screen. */
  const zoomAround = useCallback(
    (factor: number, anchor: number) =>
      setSaved((previous) => {
        const now = fit(previous.zoom, previous.start);
        const onScreen = (anchor - now.start) * now.zoom; // 0–1 across the timeline
        const zoom = clamp(now.zoom * factor, 1, maxZoom);
        return fit(zoom, anchor - onScreen / zoom);
      }),
    [fit, maxZoom],
  );

  /** Show from `start` to `end` (fractions of the video). */
  const showSpan = useCallback((start: number, end: number) => setSaved(fit(1 / Math.max(end - start, 1e-6), start)), [fit]);

  const panBy = useCallback((delta: number) => setSaved((previous) => fit(previous.zoom, previous.start + delta)), [fit]);
  const panTo = useCallback((start: number) => setSaved((previous) => fit(previous.zoom, start)), [fit]);

  return useMemo(() => {
    const end = view.start + span;
    const contains = (fraction: number) => fraction >= view.start && fraction <= end;
    return {
      zoom: view.zoom,
      start: view.start,
      end,
      maxZoom,
      contains,
      zoomAround,
      showSpan,
      panBy,
      panTo,
      /**
       * − / + and the keys: zoom around the playhead (a fraction) if it's on screen,
       * else around the middle of what's shown.
       */
      zoomAtPlayhead: (factor: number, playhead: number) => zoomAround(factor, contains(playhead) ? playhead : view.start + span / 2),
      /** Back to the whole video. */
      reset: () => setSaved({ zoom: 1, start: 0 }),
      /** Scroll so `fraction` is on screen: near the left edge when moving forward past the end, else in the middle. */
      reveal: (fraction: number) => panTo(fraction > end ? fraction - span * 0.1 : fraction - span / 2),
    };
  }, [view.zoom, view.start, span, maxZoom, zoomAround, showSpan, panBy, panTo]);
}

export type TimelineZoom = ReturnType<typeof useTimelineZoom>;
