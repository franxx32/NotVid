import { shortPath } from "../shared/format";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import type { Theme } from "../theme/useTheme";

interface Props {
  /** The reviewed folder; left out on the sign-in screen. */
  dir?: string;
  connected?: boolean;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  /** "Done": finish the review and stop NotVid. Left out where there's nothing to finish. */
  onDone?: () => void;
}

/** Logo, folder path, save state, the theme switch and "Done". */
export function TopBar({ dir, connected, theme, onThemeChange, onDone }: Props) {
  const showStatus = connected !== undefined;
  return (
    <header className="top">
      <span className="logo">NotVid</span>
      {showStatus && (
        <span className="path mono" title={dir}>
          {dir ? shortPath(dir) : "…"}
        </span>
      )}
      <span className="grow" />
      {showStatus && (
        <span className={`saved${connected ? "" : " off"}`}>
          <i />
          {connected ? "Autosaved to notvid.json" : "Not connected"}
        </span>
      )}
      <ThemeSwitch theme={theme} onChange={onThemeChange} />
      {onDone && (
        <button className="soft small done-button" onClick={onDone} disabled={!connected} title="Finish the review and stop NotVid">
          Done
        </button>
      )}
    </header>
  );
}
