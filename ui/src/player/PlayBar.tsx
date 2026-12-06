import type { MediaKind } from "../api/types";
import { timecode } from "../shared/format";
import { canDictate } from "../voice/useDictation";
import type { useVolume } from "./useVolume";

interface Props {
  media: MediaKind;
  /** For an image: its size, shown in place of the time. */
  pictureSize: { w: number; h: number } | null;
  playing: boolean;
  time: number;
  duration: number;
  frame: number;
  /** Hidden while the comment box floats next to a shape. */
  showCommentButton: boolean;
  commentLabel: string;
  canComment: boolean;
  volume: ReturnType<typeof useVolume>;
  onStep: (frames: number) => void;
  onTogglePlay: () => void;
  onComment: () => void;
}

/**
 * Glass bar at the bottom of the video: step, play, volume, time, frame number, and "Comment…".
 * A sound has no frame number (and the arrows step 0.1 s); an image has only its size and "Comment…".
 */
export function PlayBar(p: Props) {
  if (p.media === "image") {
    // While the comment box floats next to a drawing, there's nothing left to show here.
    if (!p.showCommentButton) return null;
    return (
      <div className="glass playbar">
        {p.pictureSize && (
          <span className="timecode mono size">
            {p.pictureSize.w}×{p.pictureSize.h}
          </span>
        )}
        <CommentPill {...p} />
      </div>
    );
  }
  const stepUnit = p.media === "audio" ? "0.1 s" : "frame";
  return (
    <div className="glass playbar">
      <button className="icon" title={`Back ${stepUnit} (←)`} onClick={() => p.onStep(-1)}>
        <svg viewBox="0 0 24 24">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <button className="play" title="Play / pause (Space)" onClick={p.onTogglePlay}>
        <svg viewBox="0 0 24 24">{p.playing ? <path d="M8 5v14M16 5v14" /> : <path d="M7 4.5v15l13-7.5z" className="solid" />}</svg>
      </button>
      <button className="icon" title={`Forward ${stepUnit} (→)`} onClick={() => p.onStep(1)}>
        <svg viewBox="0 0 24 24">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <Volume {...p.volume} />
      <span className="timecode mono">
        {timecode(p.time)} <span className="dim">/ {timecode(p.duration)}</span>
      </span>
      {p.media === "video" && <span className="frame-no mono">f {p.frame}</span>}
      {p.showCommentButton && <CommentPill {...p} />}
    </div>
  );
}

function CommentPill(p: Props) {
  return (
    <button className="comment-pill" onClick={p.onComment} disabled={!p.canComment} title={canDictate ? "Comment (C) · hold R to speak a note" : "Comment (C)"}>
      <span>{p.canComment ? p.commentLabel : "Reload the new version to comment"}</span>
      <kbd>C</kbd>
    </button>
  );
}

/** Speaker button (mute) and a volume slider. */
function Volume({ volume, silent, setVolume, toggleMute }: ReturnType<typeof useVolume>) {
  const shown = silent ? 0 : volume;
  return (
    <div className="volume">
      <button className="icon" title={silent ? "Unmute" : "Mute"} onClick={toggleMute}>
        <svg viewBox="0 0 24 24">
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" className="solid" />
          {silent ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d={volume > 0.5 ? "M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" : "M15.5 9a4 4 0 0 1 0 6"} />}
        </svg>
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={shown}
        aria-label="Volume"
        title={`Volume ${Math.round(shown * 100)}%`}
        style={{ "--fill": `${shown * 100}%` } as React.CSSProperties}
        onChange={(event) => setVolume(Number(event.target.value))}
        // Keep arrow keys for frame stepping, not the slider.
        onKeyDown={(event) => event.key.startsWith("Arrow") && event.preventDefault()}
      />
    </div>
  );
}
