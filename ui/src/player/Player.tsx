import { type RefObject, useRef } from "react";
import type { MediaKind, Shape } from "../api/types";
import { ComposerPanel } from "../composer/ComposerPanel";
import { FloatingComposer } from "../composer/FloatingComposer";
import { RangeComposer } from "../composer/RangeComposer";
import { boundingBox } from "../drawing/geometry";
import type { Tool } from "../drawing/tools";
import { frameAt } from "../model/frames";
import { compositionEngine } from "../model/media";
import type { Draft } from "../review/useDraft";
import type { CommentDraft } from "../review/types";
import { useElementSize } from "../shared/useElementSize";
import { AudioCard } from "./AudioCard";
import { BlurredBackdrop } from "./BlurredBackdrop";
import { CompositionStage } from "./CompositionStage";
import { DrawingOverlay } from "./DrawingOverlay";
import { fitFrame } from "./fitFrame";
import type { Playable } from "./playable";
import { PlayBar } from "./PlayBar";
import { ToolBar } from "./ToolBar";
import type { useSpeed } from "./useSpeed";
import { useVolume } from "./useVolume";
import type { Mic } from "../voice/MicButton";

interface Props {
  /**
   * Video, image, sound or live composition. A sound plays in a hidden <video>, and a composition in
   * HyperFrames' or Remotion's player dressed as one (player/playable.ts), so the same player code works for them.
   */
  media: MediaKind;
  videoRef: RefObject<Playable | null>;
  /** The picture, for an image. */
  imageRef: RefObject<HTMLImageElement | null>;
  /** URL of the file, or null when there's nothing to show. */
  src: string | null;
  fileName: string | null;
  /** "mp3", "pcm_s16le"… from ffprobe, shown for sounds. */
  codec: string | undefined;
  missing: boolean;
  fps: number;
  time: number;
  duration: number;
  playing: boolean;
  pictureSize: { w: number; h: number } | null;
  /** An image loaded: its size in pixels. */
  onImageSize: (size: { w: number; h: number }) => void;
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
  /** Playback speed; kept by the review screen, so the keyboard can change it too. */
  speed: ReturnType<typeof useSpeed>;
  /** The part of the video the timeline shows (fractions), so the range comment box can point at its range. */
  timelineWindow: { start: number; zoom: number };
  onTogglePlay: () => void;
  onStep: (frames: number) => void;
  /** Jump this many seconds (negative: back). */
  onSkip: (seconds: number) => void;
}

/**
 * The video (or image, or sound) with everything on it: the drawing layer, the tools,
 * and at the bottom either the play bar or a comment box.
 */
export function Player(p: Props) {
  const { draft } = p;
  const stageRef = useRef<HTMLDivElement>(null);
  const stage = useElementSize(stageRef);
  const aspect = p.pictureSize ? p.pictureSize.w / p.pictureSize.h : 16 / 9;
  const frameBox = fitFrame(stage.width, stage.height, aspect);
  const frame = frameAt(p.time, p.fps);
  const hasFile = !!p.src && !p.missing;
  const plays = p.media !== "image";
  const canDraw = p.media !== "audio";
  const volume = useVolume(p.videoRef, hasFile && plays ? p.src : null);

  // The draft's shapes show only on the frame they were drawn on.
  const onDraftFrame = draft.shapesFrame === null || draft.shapesFrame === frame;
  const visibleShapes = onDraftFrame ? draft.shapes : [];
  const commentFrame = draft.shapesFrame ?? frame;

  // The comment box sits next to the selected shape, else the last one drawn.
  const focusIndex = draft.selectedShape !== null && draft.selectedShape < visibleShapes.length ? draft.selectedShape : visibleShapes.length - 1;
  const focusShape = visibleShapes[focusIndex];
  const focusBox = focusShape ? toStagePixels(boundingBox(focusShape), frameBox) : null;

  const comment = draft.comment;

  /** A <video> is a Playable as it is: the page's ref holds it. */
  const videoElementRef = p.videoRef as RefObject<HTMLVideoElement | null>;

  /** With the select tool, a click on the picture unselects the shape, else plays / pauses. */
  function clickPicture() {
    if (p.tool !== "select") return;
    if (draft.selectedShape !== null) draft.setSelectedShape(null);
    else p.onTogglePlay();
  }
  const floatsBesideShape = comment?.kind === "frame" && focusBox !== null;
  const floatsOverRange = comment?.kind === "range" && draft.range !== null && p.duration > 0;

  return (
    <div className="stage" ref={stageRef}>
      {p.media === "video" && <BlurredBackdrop videoRef={p.videoRef} playing={p.playing} src={p.src} />}
      {p.media === "image" && hasFile && <img className="fill" src={p.src!} alt="" draggable={false} />}

      {!hasFile ? (
        <div className="stage-empty">{p.missing ? "This file is no longer in the folder." : "Pick a file on the left."}</div>
      ) : p.media === "image" ? (
        <img
          ref={p.imageRef}
          src={p.src!}
          alt={p.fileName ?? ""}
          className="video"
          style={{ left: frameBox.x, top: frameBox.y, width: frameBox.w, height: frameBox.h }}
          draggable={false}
          onLoad={(event) => p.onImageSize({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
          onClick={() => draft.selectedShape !== null && draft.setSelectedShape(null)}
        />
      ) : p.media === "composition" ? (
        <CompositionStage
          playerRef={p.videoRef}
          src={p.src!}
          engine={compositionEngine(p.fileName ?? "")}
          fps={p.fps}
          frameBox={frameBox}
          onClick={clickPicture}
        />
      ) : p.media === "audio" ? (
        <>
          {/* A <video> plays sounds too, and the clock, playback and volume code all work on it. */}
          <video ref={videoElementRef} src={p.src!} className="audio-element" preload="auto" />
          <AudioCard fileName={p.fileName} codec={p.codec} duration={p.duration} playing={p.playing} onTogglePlay={p.onTogglePlay} />
        </>
      ) : (
        <video
          ref={videoElementRef}
          src={p.src!}
          className="video"
          style={{ left: frameBox.x, top: frameBox.y, width: frameBox.w, height: frameBox.h }}
          playsInline
          preload="auto"
          onClick={clickPicture}
        />
      )}

      {hasFile && canDraw && (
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
          onTap={plays ? p.onTogglePlay : () => {}}
        />
      )}

      {canDraw && <ToolBar tool={p.tool} onToolChange={p.onToolChange} canUndo={draft.hasShapes} onUndo={draft.undoLastShape} />}

      {floatsBesideShape && (
        <FloatingComposer
          media={p.media}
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
        <RangeComposer draft={draft} range={draft.range!} duration={p.duration} timelineWindow={p.timelineWindow} stage={stage} saving={p.saving} onSave={p.onSaveComment} mic={p.mic} />
      ) : comment && !floatsBesideShape ? (
        <ComposerPanel
          media={p.media}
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
          media={p.media}
          pictureSize={p.pictureSize}
          playing={p.playing}
          time={p.time}
          duration={p.duration}
          frame={frame}
          showCommentButton={!floatsBesideShape}
          commentLabel={commentButtonLabel(visibleShapes.length, p.media)}
          canComment={p.canComment}
          volume={volume}
          speed={p.speed}
          onStep={p.onStep}
          onSkip={p.onSkip}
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

function commentButtonLabel(shapeCount: number, media: MediaKind): string {
  if (shapeCount === 0) return media === "audio" ? "Comment on this moment…" : "Comment…";
  return `Comment on ${shapeCount === 1 ? "this shape" : `these ${shapeCount} shapes`}…`;
}
