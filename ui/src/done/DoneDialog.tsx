import { useState } from "react";
import { api, errorMessage } from "../api/client";
import { plural } from "../shared/format";
import { TabClosing } from "../shared/TabClosing";

interface Props {
  openNotes: number;
  agentWaiting: boolean;
  onClose: () => void;
  /** NotVid accepted "Done" and is stopping. */
  onFinished: (agentWasWaiting: boolean) => void;
}

/** "Done": confirm, then tell the server. A waiting agent hears the review is over; NotVid stops. */
export function DoneDialog({ openNotes, agentWaiting, onClose, onFinished }: Props) {
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    if (finishing) return;
    setFinishing(true);
    setError(null);
    try {
      const result = await api.done();
      onFinished(result.agentWaiting);
    } catch (e) {
      setError(errorMessage(e));
      setFinishing(false);
    }
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation(); // keys don't reach the page's shortcuts
    if (event.key === "Escape") onClose();
  };

  return (
    <div className="scrim" onMouseDown={onClose} onKeyDown={onKeyDown}>
      <div className="panel dialog" onMouseDown={(event) => event.stopPropagation()} role="dialog" aria-label="Finish the review">
        <h2>{agentWaiting ? "Finish the review?" : "Close NotVid?"}</h2>
        <p className="lead">
          {agentWaiting
            ? "Your agent is told the review is over, so it stops asking for rounds. Then NotVid stops."
            : "This stops NotVid in your terminal. Your notes are saved in notvid.json."}
        </p>
        {agentWaiting && openNotes > 0 && (
          <p className="lead">
            {plural(openNotes, "open note")} won't be sent to fix. To have them fixed, use <b>Send to agent</b> instead.
          </p>
        )}
        {error && <p className="error">{error}</p>}
        <div className="dialog-foot">
          <span className="grow" />
          <button className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" onClick={finish} disabled={finishing} autoFocus>
            {finishing ? "Finishing…" : agentWaiting ? "Finish review" : "Close NotVid"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Shown after "Done", in place of the review; the tab then closes. It goes away if NotVid starts again. */
export function FinishedScreen({ agentWasWaiting }: { agentWasWaiting: boolean }) {
  return (
    <div className="signin">
      <div className="signin-card">
        <h1>Review finished</h1>
        <p>{agentWasWaiting ? "Your agent was told you're done. " : ""}NotVid has stopped.</p>
        <TabClosing afterwards="You can close this tab. If NotVid starts again in this folder, this page comes back by itself." />
      </div>
    </div>
  );
}
