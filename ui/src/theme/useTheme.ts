import { useEffect, useState } from "react";
import { loadSetting, saveSetting } from "../shared/storage";

export type Theme = "system" | "light" | "dark";

/**
 * Light, dark, or follow the system. Sets `data-theme` on <html>; without it,
 * styles/theme.css follows the system setting. index.html applies the saved
 * choice before the first paint, so dark mode doesn't flash light.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(savedTheme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
    saveSetting("theme", theme);
  }, [theme]);
  return [theme, setTheme] as const;
}

function savedTheme(): Theme {
  const saved = loadSetting("theme");
  return saved === "light" || saved === "dark" ? saved : "system";
}
