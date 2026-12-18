import { useEffect } from "react";
import { swallowNextClick } from "../shared/dom";

/** Clicks on these keep the draft: the comment boxes, the tools, the shapes and the draft range. */
const PARTS_OF_THE_DRAFT = [
  ".floating-composer",
  ".composer",
  ".tools",
  ".shape-x",
  ".overlay .hit",
  ".overlay.drawing",
  ".comment-pill",
  ".scrim",
  ".bar.draft",
].join(", ");

/**
 * Clicking anywhere else drops a drawing or range you haven't written anything
 * for. If you did write something, it stays (only the shape selection goes).
 */
export function useClickAwayDiscard(options: { isPending: boolean; hasText: boolean; discard: () => void; deselect: () => void }) {
  const { isPending, hasText, discard, deselect } = options;
  useEffect(() => {
    if (!isPending) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(PARTS_OF_THE_DRAFT)) return;
      if (hasText) deselect();
      else discard();
      // A click on the video that only dismisses the draft shouldn't also start playback.
      if (event.target instanceof HTMLVideoElement || (event.target instanceof Element && event.target.closest(".composition"))) swallowNextClick();
    };
    // Capture phase: we see the press before anything on the page handles it.
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
    // `discard` and `deselect` only call state setters, which never change,
    // so the listener doesn't need to be re-added when they do.
  }, [isPending, hasText]);
}

/** Playing or stepping away from the frame you drew on drops the drawing too (unless you wrote something). */
export function useDiscardOnFrameChange(options: { frame: number; shapesFrame: number | null; hasText: boolean; discard: () => void }) {
  const { frame, shapesFrame, hasText, discard } = options;
  useEffect(() => {
    if (shapesFrame !== null && frame !== shapesFrame && !hasText) discard();
    // Only a change of frame should trigger this, not typing.
  }, [frame, shapesFrame]); // eslint-disable-line react-hooks/exhaustive-deps
}
