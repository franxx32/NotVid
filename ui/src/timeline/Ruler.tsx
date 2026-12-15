import { shortTime } from "../shared/format";

/** Tick spacings to choose from, in seconds. The small ones are for a zoomed-in timeline. */
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** Ticks at least this many pixels apart. */
const MIN_TICK_SPACING = 70;

interface Props {
  duration: number;
  /** Width of the whole video on the timeline, in pixels (more than the screen when zoomed in). */
  width: number;
  /** The seconds on screen: only these ticks are drawn. */
  from: number;
  to: number;
  /** Position of time `t` as a CSS `left` value. */
  leftOf: (t: number) => string;
  pointerHandlers: React.DOMAttributes<HTMLDivElement>;
}

/** Time labels above the strip. Drag on it to scrub. */
export function Ruler({ duration, width, from, to, leftOf, pointerHandlers }: Props) {
  const { step, times } = tickTimes(duration, width, from, to);
  return (
    <div className="ruler mono" title="Drag to scrub" {...pointerHandlers}>
      {times.map((t) => (
        <span key={t} className={t === 0 ? "first" : undefined} style={{ left: leftOf(t) }}>
          {tickLabel(t, step)}
        </span>
      ))}
    </div>
  );
}

function tickTimes(duration: number, width: number, from: number, to: number) {
  if (!duration || !width) return { step: 1, times: [] };
  const step = STEPS.find((seconds) => (seconds / duration) * width >= MIN_TICK_SPACING) ?? STEPS[STEPS.length - 1];
  const times: number[] = [];
  // One tick beyond each edge, so a label half off screen still shows its visible half.
  const first = Math.max(0, Math.floor(from / step) - 1);
  const last = Math.min(Math.floor(duration / step + 1e-6), Math.ceil(to / step) + 1);
  for (let i = first; i <= last; i++) times.push(Math.round(i * step * 10) / 10);
  return { step, times };
}

/** `75` → `1:15`; between whole seconds, with tenths: `1:15.5`. */
function tickLabel(t: number, step: number): string {
  const whole = Math.floor(t + 1e-6);
  const tenths = Math.round((t - whole) * 10) % 10;
  if (step >= 1 || tenths === 0) return shortTime(whole);
  return `${shortTime(whole)}.${tenths}`;
}
