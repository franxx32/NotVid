// Frame math. Frame n is on screen from n/fps up to (n+1)/fps.

/** The frame shown at time `t`. */
export const frameAt = (t: number, fps: number) => Math.max(0, Math.floor(t * fps + 1e-4));

/** The middle of frame `n`. Seeking there never lands on a neighbour by rounding. */
export const timeOfFrame = (n: number, fps: number) => (n + 0.5) / fps;

/** The last frame of a video that is `duration` seconds long. */
export const lastFrame = (duration: number, fps: number) => Math.max(0, Math.floor(duration * fps) - 1);
