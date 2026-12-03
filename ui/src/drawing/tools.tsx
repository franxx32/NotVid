import type { ReactNode } from "react";

/** "select" moves shapes; the others draw. */
export type Tool = "select" | "pen" | "circle" | "rect" | "arrow";
export type DrawingTool = Exclude<Tool, "select">;

/** The tool you start with, and go back to after saving a note or pressing Esc: highlight right away. */
export const DEFAULT_TOOL: Tool = "pen";

/** The single highlighter colour for drawings, and its stroke width in screen pixels. */
export const MARK_COLOR = "#F2B33D";
export const STROKE_WIDTH = 6;

export const TOOLS: { id: Tool; key: string; label: string; icon: ReactNode }[] = [
  { id: "select", key: "V", label: "Select and move", icon: <path d="M6 3l12 9-6 1.2L9 20z" /> },
  { id: "pen", key: "P", label: "Pen", icon: <path d="M4 20c3-1 5-4 8-7l5-5a2.1 2.1 0 0 0-3-3l-5 5c-3 3-6 5-7 8" /> },
  { id: "circle", key: "O", label: "Circle", icon: <circle cx="12" cy="12" r="8" /> },
  { id: "rect", key: "M", label: "Rectangle", icon: <rect x="4" y="6" width="16" height="12" rx="2" /> },
  { id: "arrow", key: "A", label: "Arrow", icon: <path d="M5 19L19 5M10 5h9v9" /> },
];

/** Keyboard key (lowercase) → tool. */
export const TOOL_KEYS: Record<string, Tool> = Object.fromEntries(TOOLS.map((tool) => [tool.key.toLowerCase(), tool.id]));
