import { useServerState } from "../api/useServerState";
import { useTheme } from "../theme/useTheme";
import { ReviewScreen } from "./ReviewScreen";

/** The whole page: the review. */
export function App() {
  const [theme, setTheme] = useTheme();
  const server = useServerState();
  return <ReviewScreen server={server} theme={theme} onThemeChange={setTheme} />;
}
