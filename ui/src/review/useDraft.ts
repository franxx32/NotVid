import { useState } from "react";
import type { NoteKind, Shape } from "../api/types";
import type { CommentDraft, TimeRange } from "./types";

/**
 * The note you are in the middle of making, before it is saved:
 * - `shapes`: what you drew, all on one frame (`shapesFrame`),
 * - `selectedShape`: the shape you can move or delete (index into `shapes`),
 * - `comment`: the open comment box and its text,
 * - `range`: the span you dragged out on the timeline.
 */
export function useDraft() {
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [shapesFrame, setShapesFrame] = useState<number | null>(null);
  const [selectedShape, setSelectedShape] = useState<number | null>(null);
  const [comment, setComment] = useState<CommentDraft | null>(null);
  const [range, setRange] = useState<TimeRange | null>(null);

  const hasText = !!comment?.text.trim();
  const hasShapes = shapes.length > 0;
  /** Anything unsaved that a click elsewhere would throw away. */
  const isPending = hasShapes || comment !== null || range !== null;

  /** A new shape on `frame`. It gets selected, and a frame comment box opens next to it. */
  function addShape(shape: Shape, frame: number) {
    // A drawing belongs to one frame: drawing on another frame starts over.
    const keep = shapesFrame === null || shapesFrame === frame ? shapes : [];
    setShapes([...keep, shape]);
    setShapesFrame(frame);
    setSelectedShape(keep.length);
    setComment((open) => (open ? { ...open, kind: "frame" } : { kind: "frame", text: "" }));
  }

  function replaceShape(index: number, shape: Shape) {
    setShapes((all) => all.map((old, i) => (i === index ? shape : old)));
  }

  function removeShape(index: number) {
    if (index < 0 || index >= shapes.length) return;
    const remaining = shapes.filter((_, i) => i !== index);
    setShapes(remaining);
    setSelectedShape(null);
    if (remaining.length === 0) {
      setShapesFrame(null);
      // Nothing left to point at: close an empty frame comment box.
      setComment((open) => (open?.kind === "frame" && !open.text.trim() ? null : open));
    }
  }

  function undoLastShape() {
    removeShape(shapes.length - 1);
  }

  /** Open the comment box for `kind`, keeping any text already typed. */
  function openComment(kind: NoteKind) {
    setComment((open) => (open ? { ...open, kind } : { kind, text: "" }));
  }

  /** Throw the whole draft away. */
  function discard() {
    setShapes([]);
    setShapesFrame(null);
    setSelectedShape(null);
    setRange(null);
    setComment(null);
  }

  /** After a frame note is saved. */
  function clearShapes() {
    setShapes([]);
    setShapesFrame(null);
    setSelectedShape(null);
  }

  return {
    shapes,
    shapesFrame,
    selectedShape,
    comment,
    range,
    hasText,
    hasShapes,
    isPending,
    setSelectedShape,
    setComment,
    setRange,
    addShape,
    replaceShape,
    removeShape,
    undoLastShape,
    openComment,
    discard,
    clearShapes,
  };
}

/** Everything `useDraft` returns. Components take this instead of a dozen separate props. */
export type Draft = ReturnType<typeof useDraft>;
