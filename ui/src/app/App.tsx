import { useServerState } from "../api/useServerState";
import { useTheme } from "../theme/useTheme";
import { ReviewScreen } from "./ReviewScreen";
import { SignInScreen } from "./SignInScreen";
import { TopBar } from "./TopBar";

/** The whole page: the sign-in screen, or the review. */
export function App() {
  const [theme, setTheme] = useTheme();
  const server = useServerState();

  if (server.notSignedIn) {
    return (
      <div className="app">
        <TopBar theme={theme} onThemeChange={setTheme} />
        <SignInScreen />
      </div>
    );
  }
  return <ReviewScreen server={server} theme={theme} onThemeChange={setTheme} />;
}
