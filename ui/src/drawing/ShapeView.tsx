import type { Shape } from "../api/types";
import { arrowHead } from "./geometry";
import { MARK_COLOR, STROKE_WIDTH } from "./tools";

interface Props {
  shape: Shape;
  /** The frame's size on screen, in pixels. */
  width: number;
  height: number;
  /** Dashed: still being drawn. */
  dashed?: boolean;
  /** An invisible, fatter copy that is easy to grab (filled, so a circle can be grabbed by its middle). */
  grabArea?: boolean;
}

/** One shape, drawn in SVG on top of the video. */
export function ShapeView({ shape, width: w, height: h, dashed, grabArea }: Props) {
  const style = {
    fill: grabArea && (shape.type === "rect" || shape.type === "circle") ? "transparent" : "none",
    stroke: grabArea ? "transparent" : MARK_COLOR,
    strokeWidth: grabArea ? 24 : STROKE_WIDTH,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeDasharray: dashed ? "14 10" : undefined,
  };
  switch (shape.type) {
    case "rect":
      return <rect x={shape.x * w} y={shape.y * h} width={shape.w * w} height={shape.h * h} rx={8} {...style} />;
    case "circle":
      return <ellipse cx={(shape.x + shape.w / 2) * w} cy={(shape.y + shape.h / 2) * h} rx={(shape.w * w) / 2} ry={(shape.h * h) / 2} {...style} />;
    case "pen":
      return <polyline points={shape.points.map(([x, y]) => `${x * w},${y * h}`).join(" ")} {...style} />;
    case "arrow": {
      const [x1, y1, x2, y2] = [shape.x1 * w, shape.y1 * h, shape.x2 * w, shape.y2 * h];
      const head = arrowHead(x1, y1, x2, y2, 22)
        .map((point) => point.join(","))
        .join(" ");
      return (
        <g>
          <line x1={x1} y1={y1} x2={x2} y2={y2} {...style} />
          <polyline points={head} {...style} />
        </g>
      );
    }
  }
}
