import { shortTime } from "../shared/format";

/** Tick spacings to choose from, in seconds. */
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** Ticks at least this many pixels apart. */
const MIN_TICK_SPACING = 70;

interface Props {
  duration: number;
  width: number;
  /** Position of time `t` as a CSS `left` value. */
  leftOf: (t: number) => string;
  pointerHandlers: React.DOMAttributes<HTMLDivElement>;
}

/** Time labels above the strip. Drag on it to scrub. */
export function Ruler({ duration, width, leftOf, pointerHandlers }: Props) {
  return (
    <div className="ruler mono" title="Drag to scrub" {...pointerHandlers}>
      {tickTimes(duration, width).map((t) => (
        <span key={t} style={{ left: leftOf(t) }}>
          {shortTime(t)}
        </span>
      ))}
    </div>
  );
}

function tickTimes(duration: number, width: number): number[] {
  if (!duration || !width) return [];
  const step = STEPS.find((seconds) => (seconds / duration) * width >= MIN_TICK_SPACING) ?? STEPS[STEPS.length - 1];
  const times: number[] = [];
  for (let t = 0; t <= duration + 1e-6; t += step) times.push(t);
  return times;
}
