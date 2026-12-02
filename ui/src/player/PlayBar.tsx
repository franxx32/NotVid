import { timecode } from "../shared/format";

interface Props {
  playing: boolean;
  time: number;
  duration: number;
  frame: number;
  /** Hidden while the comment box floats next to a shape. */
  showCommentButton: boolean;
  commentLabel: string;
  canComment: boolean;
  onStep: (frames: number) => void;
  onTogglePlay: () => void;
  onComment: () => void;
}

/** Glass bar at the bottom of the video: step, play, time, frame number, and "Comment…". */
export function PlayBar(p: Props) {
  return (
    <div className="glass playbar">
      <button className="icon" title="Previous frame (←)" onClick={() => p.onStep(-1)}>
        <svg viewBox="0 0 24 24">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <button className="play" title="Play / pause (Space)" onClick={p.onTogglePlay}>
        <svg viewBox="0 0 24 24">{p.playing ? <path d="M8 5v14M16 5v14" /> : <path d="M7 4.5v15l13-7.5z" className="solid" />}</svg>
      </button>
      <button className="icon" title="Next frame (→)" onClick={() => p.onStep(1)}>
        <svg viewBox="0 0 24 24">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <span className="timecode mono">
        {timecode(p.time)} <span className="dim">/ {timecode(p.duration)}</span>
      </span>
      <span className="frame-no mono">f {p.frame}</span>
      {p.showCommentButton && (
        <button className="comment-pill" onClick={p.onComment} disabled={!p.canComment}>
          <span>{p.canComment ? p.commentLabel : "Reload the new version to comment"}</span>
          <kbd>C</kbd>
        </button>
      )}
    </div>
  );
}
