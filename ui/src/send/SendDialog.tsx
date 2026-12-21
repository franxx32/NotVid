import { useEffect, useRef, useState } from "react";
import { api, errorMessage, NotRunningError } from "../api/client";
import type { NoteKind, Project } from "../api/types";
import { filesWord, kindLabel, mediaOf } from "../model/media";
import { isOpen } from "../model/notes";
import { plural } from "../shared/format";
import { TabClosing } from "../shared/TabClosing";

interface Props {
  /** The folder under review. */
  dir: string;
  project: Project;
  agentWaiting: boolean;
  /** False while NotVid isn't running; the page reconnects by itself. */
  connected: boolean;
  onClose: () => void;
}

/** How often to try again while NotVid isn't running. */
const RETRY_MS = 1500;

/**
 * "Send to agent": a summary of the open notes, an optional message, then a confirmation.
 * If NotVid isn't running (an agent's `review --wait` just ended, say), the round is sent
 * as soon as it runs again.
 */
export function SendDialog({ dir: currentDir, project, agentWaiting, connected, onClose }: Props) {
  /** The folder when the dialog opened: the page may reconnect to a NotVid for another one. */
  const [dir] = useState(currentDir);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ agentWasWaiting: boolean; round: number } | null>(null);
  /** Send was pressed but got no answer: the round there was before that. It is tried again until it gets one. */
  const [unansweredAfter, setUnansweredAfter] = useState<number | null>(null);
  const waiting = unansweredAfter !== null;

  async function send() {
    if (sending) return;
    const roundBefore = unansweredAfter ?? project.session.round;
    setSending(true);
    setError(null);
    try {
      const result = await api.submit(dir, message.trim(), unansweredAfter ?? undefined);
      setUnansweredAfter(null);
      setSent({ agentWasWaiting: result.agentWaiting, round: result.round });
    } catch (e) {
      if (e instanceof NotRunningError) {
        setUnansweredAfter(roundBefore);
      } else {
        setUnansweredAfter(null);
        setError(errorMessage(e));
      }
    } finally {
      setSending(false);
    }
  }

  // Try again: every moment while NotVid is away, and right when the page reconnects.
  const latestSend = useRef(send);
  latestSend.current = send;
  useEffect(() => {
    if (!waiting) return;
    if (connected) void latestSend.current();
    const timer = window.setInterval(() => void latestSend.current(), RETRY_MS);
    return () => window.clearInterval(timer);
  }, [waiting, connected]);

  // Esc closes; ⌘↵ sends (or closes once sent). Keys don't reach the page's shortcuts.
  const onKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Escape") onClose();
    else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (sent) onClose();
      else void send();
    }
  };

  return (
    <div className="scrim" onMouseDown={onClose} onKeyDown={onKeyDown}>
      <div className="panel dialog" onMouseDown={(event) => event.stopPropagation()} role="dialog" aria-label="Send to agent">
        {sent ? (
          <SentMessage round={sent.round} agentWasWaiting={sent.agentWasWaiting} onClose={onClose} />
        ) : (
          <SendForm
            project={project}
            agentWaiting={agentWaiting}
            message={message}
            setMessage={setMessage}
            error={error}
            sending={sending || waiting}
            waiting={waiting}
            onSend={send}
            onCancel={onClose}
          />
        )}
      </div>
    </div>
  );
}

interface FormProps {
  project: Project;
  agentWaiting: boolean;
  message: string;
  setMessage: (message: string) => void;
  error: string | null;
  sending: boolean;
  /** Pressed, but NotVid isn't running: it is sent when NotVid is back. */
  waiting: boolean;
  onSend: () => void;
  onCancel: () => void;
}

function SendForm({ project, agentWaiting, message, setMessage, error, sending, waiting, onSend, onCancel }: FormProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => textareaRef.current?.focus({ preventScroll: true }), []);

  const videos = project.videos
    .map((video) => ({ file: video.file, media: mediaOf(video), notes: video.notes.filter(isOpen) }))
    .filter((video) => video.notes.length > 0);
  const total = videos.reduce((sum, video) => sum + video.notes.length, 0);
  const snapshots = videos.reduce((sum, video) => sum + video.notes.filter((note) => note.snapshot).length, 0);

  return (
    <>
      <h2>Send to agent</h2>
      <p className="lead">
        {plural(total, "open note")} in {plural(videos.length, filesWord(project.videos))}.{" "}
        {agentWaiting ? "Your agent is waiting and gets them right away." : "No agent is waiting yet; it picks these up when it runs notvid review."}
      </p>
      <ul className="send-list">
        {videos.map((video) => (
          <li key={video.file}>
            <span className="mono file">{video.file}</span>
            <span className="kinds">
              {(["frame", "range", "video"] as NoteKind[]).map((kind) => {
                const count = video.notes.filter((note) => note.kind === kind).length;
                return count ? (
                  <span key={kind} className={`badge ${kind}`}>
                    {count} {kind === "video" ? "whole" : kindLabel(kind, video.media).toLowerCase()}
                  </span>
                ) : null;
              })}
            </span>
          </li>
        ))}
      </ul>
      <label className="field">
        <span>A note for all {filesWord(project.videos)}s (optional)</span>
        <textarea
          ref={textareaRef}
          rows={3}
          value={message}
          placeholder="e.g. Keep the music, only fix what I marked."
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
      <p className="files mono">Writes notvid.json{snapshots ? ` · ${plural(snapshots, "snapshot")} in .notvid/snapshots` : ""}</p>
      {error && <p className="error">{error}</p>}
      {waiting && (
        <p className="error" role="status">
          NotVid isn't running right now. Your notes are saved. Keep this open and they're sent as soon as your agent, or <code>npx notvid</code> in this
          folder, starts it again.
        </p>
      )}
      <div className="dialog-foot">
        <span className="grow" />
        <button className="ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="send" onClick={onSend} disabled={sending}>
          {waiting ? "Waiting for NotVid…" : sending ? "Sending…" : "Send"} <kbd>⌘↵</kbd>
        </button>
      </div>
    </>
  );
}

function SentMessage({ round, agentWasWaiting, onClose }: { round: number; agentWasWaiting: boolean; onClose: () => void }) {
  return (
    <>
      <h2>{agentWasWaiting ? "Sent to your agent" : "Saved for your agent"}</h2>
      <p className="lead">
        {agentWasWaiting
          ? `Round ${round} is on its way. Your agent opens NotVid again with its next render.`
          : `Round ${round} is saved, and your agent gets it the next time it asks. If it isn't running, tell it to run:`}
      </p>
      {!agentWasWaiting && <pre className="cmd mono">npx notvid review --wait</pre>}
      {/* The agent opens a new tab with its next render. With no agent waiting, the tab stays: it shows what to run. */}
      {agentWasWaiting && <TabClosing />}
      <div className="dialog-foot">
        <span className="grow" />
        <button className="primary" onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    </>
  );
}
