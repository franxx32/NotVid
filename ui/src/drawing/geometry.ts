// Shape math. All coordinates are 0–1 fractions of the frame, so a drawing
// stays in place whatever size the video is shown at.

import type { Shape } from "../api/types";
import { clamp } from "../shared/dom";
import type { DrawingTool } from "./tools";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A rectangle, circle or arrow from a drag between two points. */
export function shapeFromDrag(tool: DrawingTool, x0: number, y0: number, x1: number, y1: number): Shape | null {
  const box = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
  switch (tool) {
    case "rect":
      return { type: "rect", ...box };
    case "circle":
      return { type: "circle", ...box };
    case "arrow":
      return { type: "arrow", x1: x0, y1: y0, x2: x1, y2: y1 };
    default:
      return null;
  }
}

/** Too small to mean anything: a click rather than a drag. */
export function isTiny(shape: Shape): boolean {
  switch (shape.type) {
    case "pen":
      return shape.points.length < 2;
    case "arrow":
      return Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) < 0.01;
    default:
      return shape.w < 0.006 && shape.h < 0.006;
  }
}

/** The smallest box around the shape. */
export function boundingBox(shape: Shape): Box {
  switch (shape.type) {
    case "rect":
    case "circle":
      return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
    case "arrow":
      return {
        x: Math.min(shape.x1, shape.x2),
        y: Math.min(shape.y1, shape.y2),
        w: Math.abs(shape.x2 - shape.x1),
        h: Math.abs(shape.y2 - shape.y1),
      };
    case "pen": {
      const xs = shape.points.map(([x]) => x);
      const ys = shape.points.map(([, y]) => y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
  }
}

/** The shape moved by (dx, dy), kept inside the frame. */
export function moveShape(shape: Shape, dx: number, dy: number): Shape {
  const box = boundingBox(shape);
  dx = clamp(dx, -box.x, 1 - box.x - box.w);
  dy = clamp(dy, -box.y, 1 - box.y - box.h);
  switch (shape.type) {
    case "rect":
    case "circle":
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case "arrow":
      return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy };
    case "pen":
      return { ...shape, points: shape.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
  }
}

/** The two short lines of an arrowhead at (x2, y2), as three points. */
export function arrowHead(x1: number, y1: number, x2: number, y2: number, length: number): [number, number][] {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const spread = 0.5;
  return [
    [x2 - length * Math.cos(angle - spread), y2 - length * Math.sin(angle - spread)],
    [x2, y2],
    [x2 - length * Math.cos(angle + spread), y2 - length * Math.sin(angle + spread)],
  ];
}

/** `2 shapes · circle, arrow` */
export function describeShapes(shapes: Shape[] | undefined): string {
  if (!shapes?.length) return "";
  const names = shapes.map((shape) => (shape.type === "rect" ? "rectangle" : shape.type));
  return `${shapes.length} shape${shapes.length === 1 ? "" : "s"} · ${[...new Set(names)].join(", ")}`;
}

/** `circle, arrow` (without the count). */
export function shapeKinds(shapes: Shape[]): string {
  return describeShapes(shapes).replace(/^\d+ shapes? · /, "");
}
