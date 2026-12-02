import type { Box } from "../drawing/geometry";

/**
 * Where the picture sits inside the stage when scaled to fit without cropping
 * (like CSS `object-fit: contain`), in stage pixels.
 */
export function fitFrame(stageWidth: number, stageHeight: number, aspect: number): Box {
  let w = stageWidth;
  let h = stageWidth / aspect;
  if (h > stageHeight) {
    h = stageHeight;
    w = stageHeight * aspect;
  }
  return { x: (stageWidth - w) / 2, y: (stageHeight - h) / 2, w, h };
}
