import { type Tool, TOOLS } from "../drawing/tools";

/** Drawing tools, top right of the video. */
export function ToolBar({ tool, onToolChange, canUndo, onUndo }: { tool: Tool; onToolChange: (tool: Tool) => void; canUndo: boolean; onUndo: () => void }) {
  return (
    <div className="glass tools" role="toolbar" aria-label="Drawing tools">
      {TOOLS.map((option) => (
        <button key={option.id} className={tool === option.id ? "on" : ""} title={`${option.label} (${option.key})`} onClick={() => onToolChange(option.id)}>
          <svg viewBox="0 0 24 24">{option.icon}</svg>
        </button>
      ))}
      <span className="sep" />
      <button title="Undo (⌘Z)" disabled={!canUndo} onClick={onUndo}>
        <svg viewBox="0 0 24 24">
          <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
        </svg>
      </button>
    </div>
  );
}
