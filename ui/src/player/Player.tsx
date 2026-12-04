import { type RefObject, useRef } from "react";
import type { Shape } from "../api/types";
import { ComposerPanel } from "../composer/ComposerPanel";
import { FloatingComposer } from "../composer/FloatingComposer";
import { RangeComposer } from "../composer/RangeComposer";
import { boundingBox } from "../drawing/geometry";
import type { Tool } from "../drawing/tools";
import { frameAt } from "../model/frames";
import type { Draft } from "../review/useDraft";
import type { CommentDraft } from "../review/types";
import { useElementSize } from "../shared/useElementSize";
import { BlurredBackdrop } from "./BlurredBackdrop";
import { DrawingOverlay } from "./DrawingOverlay";
import { fitFrame } from "./fitFrame";
import { PlayBar } from "./PlayBar";
import { ToolBar } from "./ToolBar";
import { useVolume } from "./useVolume";
import type { Mic } from "../voice/MicButton";

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** URL of the video, or null when there's nothing to play. */
  src: string | null;
  missing: boolean;
  fps: number;
  time: number;
  duration: number;
  playing: boolean;
  pictureSize: { w: number; h: number } | null;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  draft: Draft;
  savedShapes: Shape[];
  canComment: boolean;
  saving: boolean;
  onDraw: (shape: Shape, frame: number) => void;
  onCommentChange: (comment: CommentDraft | null) => void;
  onOpenComment: () => void;
  onSaveComment: () => void;
  /** Speaking into the open comment box. */
  mic: Mic;
  onTogglePlay: () => void;
  onStep: (frames: number) => void;
}

/**
 * The video with everything on it: the drawing layer, the tools, and at the
 * bottom either the play bar or a comment box.
 */
export function Player(p: Props) {
  const { draft } = p;
  const stageRef = useRef<HTMLDivElement>(null);
  const stage = useElementSize(stageRef);
  const aspect = p.pictureSize ? p.pictureSize.w / p.pictureSize.h : 16 / 9;
  const frameBox = fitFrame(stage.width, stage.height, aspect);
  const frame = frameAt(p.time, p.fps);
  const hasVideo = !!p.src && !p.missing;
  const volume = useVolume(p.videoRef, hasVideo ? p.src : null);

  // The draft's shapes show only on the frame they were drawn on.
  const onDraftFrame = draft.shapesFrame === null || draft.shapesFrame === frame;
  const visibleShapes = onDraftFrame ? draft.shapes : [];
  const commentFrame = draft.shapesFrame ?? frame;

  // The comment box sits next to the selected shape, else the last one drawn.
  const focusIndex = draft.selectedShape !== null && draft.selectedShape < visibleShapes.length ? draft.selectedShape : visibleShapes.length - 1;
  const focusShape = visibleShapes[focusIndex];
  const focusBox = focusShape ? toStagePixels(boundingBox(focusShape), frameBox) : null;

  const comment = draft.comment;
  const floatsBesideShape = comment?.kind === "frame" && focusBox !== null;
  const floatsOverRange = comment?.kind === "range" && draft.range !== null && p.duration > 0;

  return (
    <div className="stage" ref={stageRef}>
      <BlurredBackdrop videoRef={p.videoRef} playing={p.playing} src={p.src} />

      {hasVideo ? (
        <video
          ref={p.videoRef}
          src={p.src!}
          className="video"
          style={{ left: frameBox.x, top: frameBox.y, width: frameBox.w, height: frameBox.h }}
          playsInline
          preload="auto"
          onClick={() => {
            if (p.tool !== "select") return;
            if (draft.selectedShape !== null) draft.setSelectedShape(null);
            else p.onTogglePlay();
          }}
        />
      ) : (
        <div className="stage-empty">{p.missing ? "This video is no longer in the folder." : "Pick a video on the left."}</div>
      )}

      {hasVideo && (
        <DrawingOverlay
          videoRef={p.videoRef}
          frameBox={frameBox}
          fps={p.fps}
          frame={frame}
          tool={p.tool}
          draft={draft}
          visibleShapes={visibleShapes}
          savedShapes={p.savedShapes}
          onDraw={p.onDraw}
          onTap={p.onTogglePlay}
        />
      )}

      <ToolBar tool={p.tool} onToolChange={p.onToolChange} canUndo={draft.hasShapes} onUndo={draft.undoLastShape} />

      {floatsBesideShape && (
        <FloatingComposer
          draft={draft}
          frame={commentFrame}
          fps={p.fps}
          shapeBox={focusBox!}
          stage={stage}
          saving={p.saving}
          onSave={p.onSaveComment}
          mic={p.mic}
        />
      )}

      {floatsOverRange ? (
        <RangeComposer draft={draft} range={draft.range!} duration={p.duration} stage={stage} saving={p.saving} onSave={p.onSaveComment} mic={p.mic} />
      ) : comment && !floatsBesideShape ? (
        <ComposerPanel
          draft={draft}
          frame={commentFrame}
          fps={p.fps}
          saving={p.saving}
          onSave={p.onSaveComment}
          onCommentChange={p.onCommentChange}
          mic={p.mic}
        />
      ) : (
        <PlayBar
          playing={p.playing}
          time={p.time}
          duration={p.duration}
          frame={frame}
          showCommentButton={!floatsBesideShape}
          commentLabel={commentButtonLabel(visibleShapes.length)}
          canComment={p.canComment}
          volume={volume}
          onStep={p.onStep}
          onTogglePlay={p.onTogglePlay}
          onComment={p.onOpenComment}
        />
      )}
    </div>
  );
}

/** A box in 0–1 frame fractions → stage pixels. */
function toStagePixels(box: { x: number; y: number; w: number; h: number }, frameBox: { x: number; y: number; w: number; h: number }) {
  return { x: frameBox.x + box.x * frameBox.w, y: frameBox.y + box.y * frameBox.h, w: box.w * frameBox.w, h: box.h * frameBox.h };
}

function commentButtonLabel(shapeCount: number): string {
  if (shapeCount === 0) return "Comment…";
  return `Comment on ${shapeCount === 1 ? "this shape" : `these ${shapeCount} shapes`}…`;
}
