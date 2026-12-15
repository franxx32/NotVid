import { useRef, useState } from "react";
import { clamp } from "../shared/dom";
import { useElementSize } from "../shared/useElementSize";
import { type TimelineZoom, ZOOM_STEP } from "./useTimelineZoom";

/** The handle is never narrower than this, so it can still be grabbed when zoomed far in. */
const MIN_HANDLE = 24;
/** Grab zone at each end of the handle, for zooming by dragging. */
const HANDLE_END = 6;

type Grip = "move" | "start" | "end";

interface Props {
  zoom: TimelineZoom;
  /** Where the playhead is, as a fraction of the video. */
  playhead: number;
}

/**
 * Under the timeline: − and +, and a bar for the whole video with a handle over the part shown.
 * Drag the handle to scroll, drag its ends to zoom, press the bar elsewhere to jump there,
 * double-click it to see the whole video again.
 */
export function ZoomBar({ zoom, playhead }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const { width: trackWidth } = useElementSize(trackRef);
  const [grip, setGrip] = useState<{ grip: Grip; x: number; start: number; end: number } | null>(null);
  const zoomed = zoom.zoom > 1.001;

  // The handle's place in pixels. Kept wide enough to grab, so the leftover track is what it travels.
  const handleWidth = Math.min(trackWidth, Math.max(MIN_HANDLE, trackWidth / zoom.zoom));
  const travel = trackWidth - handleWidth;
  const handleLeft = zoomed ? (zoom.start / (1 - 1 / zoom.zoom)) * travel : 0;

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !trackWidth) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const onHandle = x >= handleLeft && x <= handleLeft + handleWidth;
    let { start } = zoom;
    if (!onHandle) {
      // Pressed beside the handle: jump so its middle is under the pointer, and keep dragging it from there.
      start = travel > 0 ? clamp((x - handleWidth / 2) / travel, 0, 1) * (1 - 1 / zoom.zoom) : 0;
      zoom.panTo(start);
    }
    const which: Grip = !onHandle ? "move" : x < handleLeft + HANDLE_END ? "start" : x > handleLeft + handleWidth - HANDLE_END ? "end" : "move";
    setGrip({ grip: which, x: event.clientX, start, end: start + 1 / zoom.zoom });
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!grip || !trackWidth) return;
    const dx = event.clientX - grip.x;
    if (grip.grip === "move") {
      if (travel > 0) zoom.panTo(grip.start + (dx / travel) * (1 - 1 / zoom.zoom));
      return;
    }
    // Dragging an end: the other end stays put, and the zoom follows.
    const minSpan = 1 / zoom.maxZoom;
    const delta = dx / trackWidth;
    if (grip.grip === "start") zoom.showSpan(clamp(grip.start + delta, 0, grip.end - minSpan), grip.end);
    else zoom.showSpan(grip.start, clamp(grip.end + delta, grip.start + minSpan, 1));
  }

  const zoomStep = (factor: number) => zoom.zoomAtPlayhead(factor, playhead);

  return (
    <div className="zoombar">
      <button className="zoom-button" title="Zoom out (−)" disabled={!zoomed} onClick={() => zoomStep(1 / ZOOM_STEP)}>
        <svg viewBox="0 0 24 24">
          <path d="M6 12h12" />
        </svg>
      </button>
      <div
        className={`zoombar-track${zoomed ? " zoomed" : ""}${grip ? " dragging" : ""}`}
        ref={trackRef}
        title={zoomed ? "Drag to scroll · drag an end to zoom · double-click to see it all" : "Drag an end to zoom in"}
        onPointerDown={startDrag}
        onPointerMove={onPointerMove}
        onPointerUp={() => setGrip(null)}
        onPointerCancel={() => setGrip(null)}
        onDoubleClick={zoom.reset}
      >
        <div className="zoombar-handle" style={{ left: handleLeft, width: handleWidth }}>
          <i className="end l" />
          <i className="end r" />
        </div>
        <div className="zoombar-playhead" style={{ left: `${clamp(playhead, 0, 1) * 100}%` }} />
      </div>
      <button className="zoom-button" title="Zoom in (+)" disabled={zoom.zoom >= zoom.maxZoom} onClick={() => zoomStep(ZOOM_STEP)}>
        <svg viewBox="0 0 24 24">
          <path d="M6 12h12M12 6v12" />
        </svg>
      </button>
      <button className="zoom-level mono" title="See the whole video (0)" disabled={!zoomed} onClick={zoom.reset}>
        {zoomLabel(zoom.zoom)}
      </button>
    </div>
  );
}

/** `1` → `1×`, `3.37` → `3.4×`, `27.6` → `28×` */
function zoomLabel(zoom: number): string {
  return `${zoom < 10 ? Math.round(zoom * 10) / 10 : Math.round(zoom)}×`;
}
