import type { NoteKind } from "../api/types";
import type { Draft } from "../review/useDraft";
import type { CommentDraft } from "../review/types";
import { timecode } from "../shared/format";
import { MicButton, type Mic } from "../voice/MicButton";
import { CommentTextarea, QuickTags, SaveButton } from "./CommentParts";

const KIND_LABELS: Record<NoteKind, string> = { frame: "Frame", range: "Range", video: "Whole video" };

const PLACEHOLDERS: Record<NoteKind, string> = {
  frame: "What's wrong in this frame?",
  range: "What's wrong in this part?",
  video: "What should change in the whole video?",
};

interface Props {
  draft: Draft;
  frame: number;
  fps: number;
  saving: boolean;
  onSave: () => void;
  /** Switching kinds can need more than a new kind (a range needs a start and end). */
  onCommentChange: (comment: CommentDraft | null) => void;
  mic: Mic;
}

/** The comment box in place of the play bar, for frame (without a drawing), range and whole-video notes. */
export function ComposerPanel({ draft, frame, fps, saving, onSave, onCommentChange, mic }: Props) {
  const comment = draft.comment!;
  const range = draft.range;
  const canSave = comment.text.trim().length > 0 && (comment.kind !== "range" || range !== null) && !saving;
  const setText = (text: string) => onCommentChange({ ...comment, text });
  const close = () => onCommentChange(null);

  return (
    <div className="panel composer">
      <div className="composer-head">
        <div className="seg">
          {(Object.keys(KIND_LABELS) as NoteKind[]).map((kind) => (
            <button key={kind} className={comment.kind === kind ? "on" : ""} onClick={() => onCommentChange({ ...comment, kind })}>
              {KIND_LABELS[kind]}
            </button>
          ))}
        </div>
        <span className="where mono">{describeWhere(comment.kind, frame, fps, range)}</span>
      </div>
      <CommentTextarea
        value={comment.text}
        placeholder={PLACEHOLDERS[comment.kind]}
        onChange={setText}
        onSave={onSave}
        canSave={canSave}
        onEscape={close}
        focusKey={comment.kind}
      />
      <div className="composer-foot">
        <MicButton mic={mic} />
        {comment.kind === "range" && <QuickTags text={comment.text} onChange={setText} />}
        <span className="grow" />
        <button className="ghost small" onClick={close}>
          Cancel
        </button>
        <SaveButton saving={saving} disabled={!canSave} onClick={onSave} />
      </div>
    </div>
  );
}

function describeWhere(kind: NoteKind, frame: number, fps: number, range: Draft["range"]): string {
  if (kind === "frame") return `Frame ${frame} · ${timecode(frame / fps)}`;
  if (kind === "range") return range ? `${timecode(range.start)} – ${timecode(range.end)}` : "Drag on the timeline to pick a range";
  return "Whole video";
}
