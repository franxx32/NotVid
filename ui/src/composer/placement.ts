// Where to put a comment box so it sits next to what it's about.

import type { Box } from "../drawing/geometry";
import { clamp } from "../shared/dom";

/** Space between a shape and its comment box. */
const GAP = 14;
/** Space between the box and the edge of the stage. */
const EDGE = 12;
/** Room the play bar takes at the bottom of the stage. */
const PLAY_BAR = 58;
/** How far the little pointer stays from the box's corners. */
const TIP_MARGIN = 18;

export interface Size {
  width: number;
  height: number;
}

export interface Placement {
  left: number;
  top: number;
  width: number;
  /** Where the box sits relative to the shape; the CSS points its tip that way. */
  side: "below" | "above" | "side";
  /** x of the little pointer, from the box's left edge. */
  tipX: number;
}

/**
 * Below the shape if it fits, else above it, else beside it.
 * `shape` is the shape's box on the stage, in pixels.
 */
export function placeNextToShape(shape: Box, stage: Size, boxHeight: number): Placement {
  const width = Math.min(330, stage.width - 2 * EDGE);
  const clampLeft = (x: number) => clamp(x, EDGE, stage.width - width - EDGE);
  const clampTop = (y: number) => clamp(y, EDGE, stage.height - boxHeight - PLAY_BAR);

  let side: Placement["side"] = "below";
  let left = clampLeft(shape.x);
  let top = shape.y + shape.h + GAP;

  const fitsBelow = top + boxHeight <= stage.height - PLAY_BAR;
  const fitsAbove = shape.y - GAP - boxHeight >= EDGE;
  if (!fitsBelow && fitsAbove) {
    side = "above";
    top = shape.y - GAP - boxHeight;
  } else if (!fitsBelow) {
    side = "side";
    top = clampTop(shape.y);
    const rightOfShape = shape.x + shape.w + GAP;
    const fitsOnTheRight = rightOfShape + width <= stage.width - EDGE;
    left = fitsOnTheRight ? rightOfShape : clampLeft(shape.x - GAP - width);
  }

  const tipX = clamp(shape.x + Math.min(shape.w / 2, 28) - left, TIP_MARGIN, width - TIP_MARGIN);
  return { left, top, width, side, tipX };
}

/** Centred over the middle of a range on the timeline, `rangeMidX` pixels from the stage's left. */
export function placeOverRange(rangeMidX: number, stage: Size): { left: number; width: number; tipX: number } {
  const width = Math.min(420, stage.width - 2 * EDGE);
  const left = clamp(rangeMidX - width / 2, EDGE, stage.width - width - EDGE);
  const tipX = clamp(rangeMidX - left, TIP_MARGIN, width - TIP_MARGIN);
  return { left, width, tipX };
}
