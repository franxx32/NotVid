import { type RefObject, useState } from "react";
import type { Shape } from "../api/types";
import { type Box, boundingBox, isTiny, moveShape, shapeFromDrag } from "../drawing/geometry";
import { ShapeView } from "../drawing/ShapeView";
import type { DrawingTool, Tool } from "../drawing/tools";
import { frameAt, timeOfFrame } from "../model/frames";
import type { Draft } from "../review/useDraft";
import { clamp } from "../shared/dom";
import type { Playable } from "./playable";

type Point = [number, number];

/** What the pointer is doing on the overlay. */
type Drag =
  | { mode: "draw"; frame: number; from: Point; to: Point; penPoints: Point[]; wasPlaying: boolean }
  | { mode: "move"; index: number; from: Point; original: Shape };

/** Pen points closer together than this (fraction of the frame) are skipped. */
const PEN_MIN_STEP = 0.003;
/** Padding around the selected shape's outline, in pixels. */
const SELECTION_PAD = 8;

interface Props {
  videoRef: RefObject<Playable | null>;
  /** Where the picture is on the stage, in pixels. */
  frameBox: Box;
  fps: number;
  /** The frame on screen. */
  frame: number;
  tool: Tool;
  draft: Draft;
  /** The draft's shapes, if they belong to the frame on screen (else empty). */
  visibleShapes: Shape[];
  /** Drawings of saved notes on this frame. */
  savedShapes: Shape[];
  onDraw: (shape: Shape, frame: number) => void;
  /** A click with a drawing tool that drew nothing: play / pause, as a click on the video does. */
  onTap: () => void;
}

/**
 * An SVG layer over the picture. With a drawing tool, drag to draw (a plain click plays / pauses).
 * With the select tool, drag a shape of the draft to move it.
 */
export function DrawingOverlay({ videoRef, frameBox, fps, frame, tool, draft, visibleShapes, savedShapes, onDraw, onTap }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const drawing = tool !== "select";
  const { w, h } = frameBox;

  function startDrawing(event: React.PointerEvent<SVGSVGElement>) {
    if (!drawing) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    // Draw on the frame you are looking at. Pausing a playing video can land a
    // frame later, so snap the video back to the frame on screen.
    const targetFrame = frame;
    const video = videoRef.current;
    const wasPlaying = !!video && !video.paused;
    if (video) {
      video.pause();
      if (frameAt(video.currentTime, fps) !== targetFrame) video.currentTime = timeOfFrame(targetFrame, fps);
    }
    const point = pointInFrame(event, event.currentTarget, true);
    setDrag({ mode: "draw", frame: targetFrame, from: point, to: point, penPoints: [point], wasPlaying });
  }

  function startMoving(index: number, event: React.PointerEvent<SVGGElement>) {
    if (drawing) return;
    event.preventDefault();
    event.stopPropagation();
    const svg = event.currentTarget.ownerSVGElement!;
    svg.setPointerCapture(event.pointerId);
    draft.setSelectedShape(index);
    setDrag({ mode: "move", index, from: pointInFrame(event, svg, false), original: draft.shapes[index] });
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (!drag) return;
    if (drag.mode === "move") {
      const [x, y] = pointInFrame(event, event.currentTarget, false);
      draft.replaceShape(drag.index, moveShape(drag.original, x - drag.from[0], y - drag.from[1]));
      return;
    }
    const point = pointInFrame(event, event.currentTarget, true);
    const last = drag.penPoints[drag.penPoints.length - 1];
    const farEnough = Math.hypot(point[0] - last[0], point[1] - last[1]) > PEN_MIN_STEP;
    const penPoints = tool === "pen" && farEnough ? [...drag.penPoints, point] : drag.penPoints;
    setDrag({ ...drag, to: point, penPoints });
  }

  function onPointerUp() {
    if (!drag) return;
    setDrag(null);
    if (drag.mode !== "draw") return;
    const shape = shapeBeingDrawn(tool, drag);
    if (shape && !isTiny(shape)) onDraw(shape, drag.frame);
    // Nothing drawn: a click. Pressing already paused a playing video; a paused one starts.
    else if (!drag.wasPlaying && draft.selectedShape === null) onTap();
  }

  const liveShape = drag?.mode === "draw" ? shapeBeingDrawn(tool, drag) : null;
  const selected = draft.selectedShape !== null && draft.selectedShape < visibleShapes.length ? boundingBox(visibleShapes[draft.selectedShape]) : null;
  const outline = selected && {
    x: selected.x * w - SELECTION_PAD,
    y: selected.y * h - SELECTION_PAD,
    w: selected.w * w + 2 * SELECTION_PAD,
    h: selected.h * h + 2 * SELECTION_PAD,
  };

  return (
    <>
      <svg
        className={`overlay${drawing ? " drawing" : ""}${drag?.mode === "move" ? " moving" : ""}`}
        style={{ left: frameBox.x, top: frameBox.y, width: w, height: h }}
        onPointerDown={startDrawing}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        {savedShapes.map((shape, i) => (
          <g key={`saved${i}`} opacity={0.85}>
            <ShapeView shape={shape} width={w} height={h} />
          </g>
        ))}
        {visibleShapes.map((shape, i) => (
          <g key={`draft${i}`} className="hit" onPointerDown={(event) => startMoving(i, event)}>
            <ShapeView shape={shape} width={w} height={h} grabArea />
            <ShapeView shape={shape} width={w} height={h} />
          </g>
        ))}
        {outline && <rect className="sel-box" x={outline.x} y={outline.y} width={outline.w} height={outline.h} rx={6} />}
        {liveShape && <ShapeView shape={liveShape} width={w} height={h} dashed />}
      </svg>

      {outline && !drag && (
        <button
          className="shape-x"
          title="Remove shape (Delete)"
          style={{ left: frameBox.x + outline.x + outline.w, top: frameBox.y + outline.y }}
          onClick={() => draft.removeShape(draft.selectedShape!)}
        >
          ×
        </button>
      )}
    </>
  );
}

/** The pointer's position as 0–1 fractions of the frame. `inside` keeps it within the frame. */
function pointInFrame(event: React.PointerEvent, element: Element, inside: boolean): Point {
  const rect = element.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  return inside ? [clamp(x, 0, 1), clamp(y, 0, 1)] : [x, y];
}

function shapeBeingDrawn(tool: Tool, drag: Extract<Drag, { mode: "draw" }>): Shape | null {
  if (tool === "pen") return { type: "pen", points: drag.penPoints };
  if (tool === "select") return null;
  return shapeFromDrag(tool as DrawingTool, drag.from[0], drag.from[1], drag.to[0], drag.to[1]);
}
