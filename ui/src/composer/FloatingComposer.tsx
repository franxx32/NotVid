import { useLayoutEffect, useRef, useState } from "react";
import type { MediaKind } from "../api/types";
import type { Box } from "../drawing/geometry";
import { shapeKinds } from "../drawing/geometry";
import type { Draft } from "../review/useDraft";
import { timecode } from "../shared/format";
import { CommentTextarea, SaveButton } from "./CommentParts";
import { MicButton, type Mic } from "../voice/MicButton";
import { placeNextToShape, type Size } from "./placement";

interface Props {
  /** Video or image (a sound has nothing to draw on). */
  media: MediaKind;
  draft: Draft;
  frame: number;
  fps: number;
  /** The shape the box points at, in stage pixels. */
  shapeBox: Box;
  stage: Size;
  saving: boolean;
  onSave: () => void;
  mic: Mic;
}

/** The comment box right next to a drawn shape. It follows the shape while you move it. */
export function FloatingComposer({ media, draft, frame, fps, shapeBox, stage, saving, onSave, mic }: Props) {
  const comment = draft.comment!;
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxHeight, setBoxHeight] = useState(128);
  // Measure after every render: the height changes as the text grows.
  useLayoutEffect(() => {
    if (boxRef.current) setBoxHeight(boxRef.current.offsetHeight);
  });

  const { left, top, width, side, tipX } = placeNextToShape(shapeBox, stage, boxHeight);
  const canSave = comment.text.trim().length > 0 && !saving;

  return (
    <div ref={boxRef} className={`panel floating-composer ${side}`} style={{ left, top, width, ["--tip" as string]: `${tipX}px` }}>
      <div className="fc-head mono">
        {media === "image" ? "Area" : `Frame ${frame} · ${timecode(frame / fps)}`} · {shapeKinds(draft.shapes)}
      </div>
      <CommentTextarea
        value={comment.text}
        placeholder="What's wrong here?"
        onChange={(text) => draft.setComment({ ...comment, text })}
        onSave={onSave}
        canSave={canSave}
        onEscape={draft.discard}
        focusKey={draft.shapesFrame}
      />
      <div className="composer-foot">
        <MicButton mic={mic} />
        <span className="hint">Press V to move it</span>
        <span className="grow" />
        <button className="ghost small" onClick={draft.discard} title="Remove the drawing and close">
          Discard
        </button>
        <SaveButton saving={saving} disabled={!canSave} onClick={onSave} />
      </div>
    </div>
  );
}
