import type { Project } from "../api/types";
import { filesWord } from "../model/media";
import { isOpen, openNoteCount } from "../model/notes";
import { plural } from "../shared/format";

/** Bottom of the Notes panel: totals across all files, the agent's state, and "Send to agent". */
export function SendFooter({ project, agentWaiting, onSend }: { project: Project | null; agentWaiting: boolean; onSend: () => void }) {
  const videos = project?.videos ?? [];
  const openTotal = openNoteCount(project);
  const videosWithOpenNotes = videos.filter((video) => video.notes.some(isOpen)).length;
  const session = project?.session;
  // Feedback was sent before the agent asked for it: it gets it when it does.
  const notPickedUp = session?.status === "submitted" && !!session.undelivered && !agentWaiting;
  // Feedback was sent and nobody is waiting for more: the agent is busy fixing.
  const agentWorking = session?.status === "submitted" && !agentWaiting && !notPickedUp;

  const agentLabel = agentWaiting ? "Agent is waiting" : notPickedUp ? "Sent · not picked up yet" : agentWorking ? `Agent is working · round ${session?.round}` : "No agent waiting";
  const agentClass = agentWaiting ? " waiting" : agentWorking ? " working" : "";

  return (
    <footer className="notes-foot">
      <div className="summary">
        <span>
          <b>{openTotal}</b> open in {plural(videosWithOpenNotes, filesWord(videos))}
        </span>
        <span className={`agent${agentClass}`}>
          <i />
          {agentLabel}
        </span>
      </div>
      <button className="send" onClick={onSend} disabled={openTotal === 0}>
        Send to agent <kbd>⌘↵</kbd>
      </button>
    </footer>
  );
}
