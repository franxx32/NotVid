import type { Draft } from "../review/useDraft";
import type { TimeRange } from "../review/types";
import { clamp } from "../shared/dom";
import { timecode } from "../shared/format";
import { CommentTextarea, QuickTags, SaveButton } from "./CommentParts";
import { MicButton, type Mic } from "../voice/MicButton";
import { placeOverRange, type Size } from "./placement";

interface Props {
  draft: Draft;
  range: TimeRange;
  duration: number;
  /** The part of the video the timeline shows (fractions), as it may be zoomed in. */
  timelineWindow: { start: number; zoom: number };
  stage: Size;
  saving: boolean;
  onSave: () => void;
  mic: Mic;
}

/** The comment box just above the timeline, pointing at the range you dragged out. */
export function RangeComposer({ draft, range, duration, timelineWindow, stage, saving, onSave, mic }: Props) {
  const comment = draft.comment!;
  const middle = (range.start + range.end) / 2 / duration;
  const middleX = clamp((middle - timelineWindow.start) * timelineWindow.zoom, 0, 1) * stage.width;
  const { left, width, tipX } = placeOverRange(middleX, stage);
  const canSave = comment.text.trim().length > 0 && !saving;
  const setText = (text: string) => draft.setComment({ ...comment, text });

  return (
    <div className="panel floating-composer above range-box" style={{ left, bottom: 10, width, ["--tip" as string]: `${tipX}px` }}>
      <div className="fc-head mono">
        Range {timecode(range.start)} – {timecode(range.end)} · {(range.end - range.start).toFixed(1)} s
      </div>
      <CommentTextarea
        value={comment.text}
        placeholder="What's wrong in this part?"
        onChange={setText}
        onSave={onSave}
        canSave={canSave}
        onEscape={draft.discard}
        focusKey="range"
      />
      <QuickTags text={comment.text} onChange={setText} />
      <div className="composer-foot">
        <MicButton mic={mic} />
        <span className="hint">Drag the bar to move or resize</span>
        <span className="grow" />
        <button className="ghost small" onClick={draft.discard}>
          Discard
        </button>
        <SaveButton saving={saving} disabled={!canSave} onClick={onSave} />
      </div>
    </div>
  );
}
