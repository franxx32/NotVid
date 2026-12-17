import { useCallback, useEffect, useState } from "react";
import { useServerState } from "../api/useServerState";
import { useTheme } from "../theme/useTheme";
import { AwayScreen } from "./Banners";
import { ReviewScreen } from "./ReviewScreen";
import { TopBar } from "./TopBar";
import { tryToCloseTab, useOneTab } from "./useOneTab";

/** The whole page: the review, or "open in another tab" when a newer tab took over. */
export function App() {
  const [theme, setTheme] = useTheme();
  const tab = useOneTab();
  const server = useServerState(!tab.away);
  /** Another tab took over and this one had nothing unsaved, so it let go of everything. */
  const [steppedAside, setSteppedAside] = useState(false);
  useEffect(() => {
    if (!tab.away) setSteppedAside(false);
  }, [tab.away]);
  const stepAside = useCallback(() => {
    tryToCloseTab();
    setSteppedAside(true);
  }, []);

  if (tab.away && steppedAside) {
    return (
      <div className="app">
        <TopBar theme={theme} onThemeChange={setTheme} />
        <AwayScreen onTakeOver={tab.takeOver} />
      </div>
    );
  }
  return <ReviewScreen server={server} theme={theme} onThemeChange={setTheme} away={tab.away} onStepAside={stepAside} onTakeOver={tab.takeOver} />;
}
