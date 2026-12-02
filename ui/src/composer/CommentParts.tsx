// Pieces shared by the three comment boxes.

import { useEffect, useRef } from "react";

/** Quick words for range notes, added to the text with one click. */
const QUICK_TAGS = ["Too slow", "Too fast", "Cut this", "Glitch", "Audio", "Text is wrong"];

interface TextareaProps {
  value: string;
  placeholder: string;
  onChange: (text: string) => void;
  /** Enter saves (Shift+Enter is a new line). */
  onSave: () => void;
  canSave: boolean;
  onEscape: () => void;
  /** The box gets focus again whenever this changes. */
  focusKey: unknown;
}

/** The text field. Enter saves, Esc closes, and keys don't reach the page's shortcuts. */
export function CommentTextarea({ value, placeholder, onChange, onSave, canSave, onEscape, focusKey }: TextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // preventScroll: focusing shouldn't scroll the video stage.
  useEffect(() => ref.current?.focus({ preventScroll: true }), [focusKey]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSave) onSave();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onEscape();
    }
    event.stopPropagation();
  };

  return <textarea ref={ref} value={value} placeholder={placeholder} rows={2} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />;
}

/** "Too slow", "Glitch"… Clicking one adds it to the text. */
export function QuickTags({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const add = (tag: string) => onChange(text ? `${text.trimEnd()} ${tag.toLowerCase()}` : tag);
  return (
    <div className="tags">
      {QUICK_TAGS.map((tag) => (
        <button key={tag} onClick={() => add(tag)}>
          {tag}
        </button>
      ))}
    </div>
  );
}

/** The Comment button, with "Saving…" while the note is being saved. */
export function SaveButton({ saving, disabled, onClick }: { saving: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button className="primary small" disabled={disabled} onClick={onClick}>
      {saving ? "Saving…" : "Comment"} <kbd>↵</kbd>
    </button>
  );
}
