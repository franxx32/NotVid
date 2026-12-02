// The PNG saved with a frame note: the frame with the drawing on it, for the agent to look at.

import type { Shape } from "../api/types";
import { frameAt, timeOfFrame } from "../model/frames";
import { seekAndWait } from "../shared/dom";
import { arrowHead } from "./geometry";
import { MARK_COLOR, STROKE_WIDTH } from "./tools";

/** Widest snapshot we save; bigger videos are scaled down. */
const MAX_WIDTH = 1920;

/** A PNG data URL of `frame` with `shapes` drawn on it. */
export async function captureFrame(video: HTMLVideoElement, frame: number, fps: number, shapes: Shape[]): Promise<string | undefined> {
  if (!video.videoWidth) return undefined;
  if (frameAt(video.currentTime, fps) !== frame) await seekAndWait(video, timeOfFrame(frame, fps));

  const width = Math.min(video.videoWidth, MAX_WIDTH);
  const height = Math.round(video.videoHeight * (width / video.videoWidth));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return undefined;

  context.drawImage(video, 0, 0, width, height);
  // Strokes look as thick as they did on screen.
  const pixelsPerScreenPixel = width / (video.clientWidth || width);
  drawShapes(context, shapes, width, height, pixelsPerScreenPixel);
  return canvas.toDataURL("image/png");
}

/** The same drawing as ShapeView, on a canvas. */
function drawShapes(context: CanvasRenderingContext2D, shapes: Shape[], w: number, h: number, scale: number) {
  context.strokeStyle = MARK_COLOR;
  context.lineWidth = STROKE_WIDTH * scale;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const shape of shapes) {
    context.beginPath();
    switch (shape.type) {
      case "rect":
        context.roundRect(shape.x * w, shape.y * h, shape.w * w, shape.h * h, 8 * scale);
        break;
      case "circle":
        context.ellipse((shape.x + shape.w / 2) * w, (shape.y + shape.h / 2) * h, (shape.w * w) / 2, (shape.h * h) / 2, 0, 0, Math.PI * 2);
        break;
      case "pen":
        shape.points.forEach(([x, y], i) => (i === 0 ? context.moveTo(x * w, y * h) : context.lineTo(x * w, y * h)));
        break;
      case "arrow": {
        const [x1, y1, x2, y2] = [shape.x1 * w, shape.y1 * h, shape.x2 * w, shape.y2 * h];
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        const [left, tip, right] = arrowHead(x1, y1, x2, y2, 22 * scale);
        context.moveTo(left[0], left[1]);
        context.lineTo(tip[0], tip[1]);
        context.lineTo(right[0], right[1]);
        break;
      }
    }
    context.stroke();
  }
}
