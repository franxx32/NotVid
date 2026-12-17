import type { NewRenderNotice } from "../review/useFollowNewRenders";
import { plural } from "../shared/format";

/** The server stopped; the page reconnects when it's back. */
export function StoppedBanner() {
  return (
    <div className="banner warn">
      <b>NotVid stopped.</b> Start it again in this folder with <code>npx notvid</code>; this page reconnects by itself.
    </div>
  );
}

/** A newer NotVid tab took over, but this one has an unsaved note, so it stays (paused) until you send or drop it. */
export function AwayBanner({ onTakeOver }: { onTakeOver: () => void }) {
  return (
    <div className="banner warn">
      <span>
        <b>NotVid is open in another tab.</b> This one is paused and keeps your unsaved note.
      </span>
      <span className="grow" />
      <button className="soft small" onClick={onTakeOver}>
        Use this tab
      </button>
    </div>
  );
}

/** A newer NotVid tab took over, and the browser didn't let this one close itself. */
export function AwayScreen({ onTakeOver }: { onTakeOver: () => void }) {
  return (
    <div className="signin">
      <div className="signin-card">
        <h1>NotVid is open in another tab</h1>
        <p>A newer tab took over, so this one stopped playing and you can close it.</p>
        <button className="soft away-take-over" onClick={onTakeOver}>
          Use this tab instead
        </button>
      </div>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return <div className="banner warn">{message}</div>;
}

/** A newer render exists, but you're mid-comment, so we didn't switch yet. */
export function OutdatedBanner({ file, newestVersion, movedNotes, onReload }: { file: string; newestVersion: number; movedNotes: number; onReload: () => void }) {
  return (
    <div className="banner">
      <span>
        <b className="mono">{file}</b> changed on disk · v{newestVersion}
        {movedNotes ? ` · ${plural(movedNotes, "note")} moved` : ""}
      </span>
      <span className="grow" />
      <button className="soft small" onClick={onReload}>
        Reload
      </button>
    </div>
  );
}

/** We switched to a new render by ourselves; says how many notes moved. */
export function SwitchedBanner({ notice, onDismiss }: { notice: NewRenderNotice; onDismiss: () => void }) {
  return (
    <div className="banner">
      <span>
        <b className="mono">{notice.file}</b> changed on disk · now showing v{notice.v}
        {movedText(notice)}
      </span>
      <span className="grow" />
      <button className="ghost small" onClick={onDismiss}>
        OK
      </button>
    </div>
  );
}

function movedText({ moved, unsure, isImage }: NewRenderNotice): string {
  if (!moved) return "";
  if (isImage) return ` · the picture changed shape, so check ${moved === 1 ? "the note" : `the ${moved} notes`} marked “may have moved”`;
  if (unsure) return ` · no time map from the agent, so check ${moved === 1 ? "the note" : `the ${moved} notes`} marked “may have moved”`;
  return ` · ${plural(moved, "note")} moved`;
}
