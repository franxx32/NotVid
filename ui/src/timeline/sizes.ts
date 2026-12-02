// Sizes and limits of the timeline, in pixels unless the name says otherwise.

/** Height of the thumbnail strip. */
export const STRIP_HEIGHT = 44;
/** Height of one range track, and the gap between tracks. */
export const TRACK_HEIGHT = 22;
export const TRACK_GAP = 3;
/** Tracks shown before the track area scrolls. */
export const MAX_VISIBLE_TRACKS = 4;
/** How far the pointer must move before a press becomes a drag. */
export const DRAG_THRESHOLD = 4;
/** Grab zone at each end of a range bar, for resizing. */
export const RESIZE_HANDLE = 7;
/** Shortest range you can make by dragging, in seconds. */
export const MIN_RANGE_SECONDS = 0.1;
/** Smallest gap between two bars on the same track. */
export const BAR_GAP = 3;

/** Top edge of track `index`. */
export const trackTop = (index: number) => TRACK_GAP + index * (TRACK_HEIGHT + TRACK_GAP);
/** Height of `count` tracks. */
export const tracksHeight = (count: number) => count * (TRACK_HEIGHT + TRACK_GAP) + TRACK_GAP;
