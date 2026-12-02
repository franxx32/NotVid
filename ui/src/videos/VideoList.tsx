import type { Video } from "../api/types";
import { isOpen, latestVersion } from "../model/notes";
import { aspectLabel, shortTime } from "../shared/format";

interface Props {
  videos: Video[];
  selected: string | null;
  onSelect: (file: string) => void;
}

/** The left-hand column: every video in the folder. */
export function VideoList({ videos, selected, onSelect }: Props) {
  return (
    <aside className="panel videos">
      <div className="panel-head">
        <h2>Videos</h2>
        <span className="count">{videos.length}</span>
      </div>
      <div className="video-list">
        {videos.length === 0 && <p className="empty">No videos in this folder yet. Add an .mp4, .mov or .webm and it shows up here.</p>}
        {videos.map((video) => (
          <VideoRow key={video.file} video={video} selected={video.file === selected} onSelect={() => onSelect(video.file)} />
        ))}
      </div>
    </aside>
  );
}

function VideoRow({ video, selected, onSelect }: { video: Video; selected: boolean; onSelect: () => void }) {
  const version = latestVersion(video);
  const details = video.missing
    ? "missing from folder"
    : version
      ? `v${version.v} · ${shortTime(version.duration)} · ${aspectLabel(version.width, version.height)}`
      : "";

  return (
    <button className={`video-row${selected ? " on" : ""}${video.missing ? " missing" : ""}`} onClick={onSelect}>
      <div className="thumb">
        {/* `#t=1` shows the frame at 1 s instead of a black first frame. */}
        {!video.missing && version && <video src={`/media/${encodeURIComponent(video.file)}?v=${version.v}#t=1`} muted preload="metadata" />}
      </div>
      <div className="meta">
        <span className="file mono">{video.file}</span>
        <span className="sub">{details}</span>
      </div>
      <NoteCountBadge video={video} />
    </button>
  );
}

/** Open notes, else fixes waiting for your check, else ✓ when everything is resolved. */
function NoteCountBadge({ video }: { video: Video }) {
  const open = video.notes.filter(isOpen).length;
  const fixed = video.notes.filter((note) => note.status === "fixed").length;
  if (open > 0) {
    return (
      <span className="open-count" title={`${open} open`}>
        {open}
      </span>
    );
  }
  if (fixed > 0) {
    return (
      <span className="fixed-count" title={`${fixed} fixed, waiting for your check`}>
        {fixed}
      </span>
    );
  }
  if (video.notes.length > 0) {
    return (
      <span className="done" title="Everything resolved">
        ✓
      </span>
    );
  }
  return null;
}
