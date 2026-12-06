import type { MediaKind, NoteKind } from "../api/types";
import { fileWord, kindLabel, NOTE_KINDS } from "../model/media";
import type { Draft } from "../review/useDraft";
import type { CommentDraft } from "../review/types";
import { timecode } from "../shared/format";
import { MicButton, type Mic } from "../voice/MicButton";
import { CommentTextarea, QuickTags, SaveButton } from "./CommentParts";

function placeholder(kind: NoteKind, media: MediaKind): string {
  if (kind === "frame") return media === "image" ? "What's wrong in this picture?" : media === "audio" ? "What's wrong at this moment?" : "What's wrong in this frame?";
  if (kind === "range") return "What's wrong in this part?";
  return `What should change in the whole ${fileWord(media)}?`;
}

interface Props {
  media: MediaKind;
  draft: Draft;
  frame: number;
  fps: number;
  saving: boolean;
  onSave: () => void;
  /** Switching kinds can need more than a new kind (a range needs a start and end). */
  onCommentChange: (comment: CommentDraft | null) => void;
  mic: Mic;
}

/** The comment box in place of the play bar, for frame (without a drawing), range and whole-file notes. */
export function ComposerPanel({ media, draft, frame, fps, saving, onSave, onCommentChange, mic }: Props) {
  const comment = draft.comment!;
  const range = draft.range;
  const canSave = comment.text.trim().length > 0 && (comment.kind !== "range" || range !== null) && !saving;
  const setText = (text: string) => onCommentChange({ ...comment, text });
  const close = () => onCommentChange(null);

  return (
    <div className="panel composer">
      <div className="composer-head">
        <div className="seg">
          {NOTE_KINDS[media].map((kind) => (
            <button key={kind} className={comment.kind === kind ? "on" : ""} onClick={() => onCommentChange({ ...comment, kind })}>
              {kindLabel(kind, media)}
            </button>
          ))}
        </div>
        <span className="where mono">{describeWhere(comment.kind, media, frame, fps, range)}</span>
      </div>
      <CommentTextarea
        value={comment.text}
        placeholder={placeholder(comment.kind, media)}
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

function describeWhere(kind: NoteKind, media: MediaKind, frame: number, fps: number, range: Draft["range"]): string {
  if (kind === "frame" && media === "image") return "Draw on the picture to point at a spot";
  if (kind === "frame" && media === "audio") return `Moment · ${timecode(frame / fps)}`;
  if (kind === "frame") return `Frame ${frame} · ${timecode(frame / fps)}`;
  if (kind === "range") return range ? `${timecode(range.start)} – ${timecode(range.end)}` : "Drag on the timeline to pick a range";
  return kindLabel(kind, media);
}
