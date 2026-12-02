// Turning numbers into text for the page.

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `12.4` → `00:12.40` (minutes:seconds.hundredths) */
export function timecode(seconds: number | undefined): string {
  if (seconds === undefined || !isFinite(seconds)) return "--:--.--";
  const hundredths = Math.round(Math.max(0, seconds) * 100);
  const minutes = Math.floor(hundredths / 6000);
  const wholeSeconds = Math.floor((hundredths % 6000) / 100);
  return `${pad2(minutes)}:${pad2(wholeSeconds)}.${pad2(hundredths % 100)}`;
}

/** `75` → `1:15` */
export function shortTime(seconds: number): string {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${pad2(rounded % 60)}`;
}

/** `1920, 1080` → `16:9`; unusual sizes stay as `1234×567`. */
export function aspectLabel(width: number, height: number): string {
  if (!width || !height) return "";
  const ratio = width / height;
  const known: [number, string][] = [
    [16 / 9, "16:9"],
    [9 / 16, "9:16"],
    [4 / 3, "4:3"],
    [1, "1:1"],
    [4 / 5, "4:5"],
    [21 / 9, "21:9"],
  ];
  const match = known.find(([value]) => Math.abs(value - ratio) < 0.02);
  return match ? match[1] : `${width}×${height}`;
}

/** `plural(1, "note")` → `1 note`, `plural(3, "note")` → `3 notes` */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** `/Users/me/work/videos/out` → `…/videos/out`, with `~` for the home folder. */
export function shortPath(dir: string): string {
  const home = dir.match(/^\/(Users|home)\/[^/]+/)?.[0];
  const path = home ? "~" + dir.slice(home.length) : dir;
  const parts = path.split("/").filter(Boolean);
  return parts.length > 3 ? "…/" + parts.slice(-2).join("/") : path;
}
