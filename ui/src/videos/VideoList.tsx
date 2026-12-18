import type { Version, Video } from "../api/types";
import { compositionEngine, filesWord, mediaOf } from "../model/media";
import { isOpen, latestVersion } from "../model/notes";
import { aspectLabel, shortTime } from "../shared/format";

interface Props {
  videos: Video[];
  selected: string | null;
  onSelect: (file: string) => void;
}

/** The left-hand column: every video, image and sound in the folder. */
export function VideoList({ videos, selected, onSelect }: Props) {
  return (
    <aside className="panel videos">
      <div className="panel-head">
        <h2>{videos.length && filesWord(videos) === "file" ? "Files" : "Videos"}</h2>
        <span className="count">{videos.length}</span>
      </div>
      <div className="video-list">
        {videos.length === 0 && (
          <p className="empty">Nothing to review in this folder yet. Add a video (.mp4, .mov, .webm), an image (.png, .jpg, .webp), a sound (.mp3, .wav, .ogg) or a HyperFrames project folder and it shows up here.</p>
        )}
        {videos.map((video) => (
          <VideoRow key={video.file} video={video} selected={video.file === selected} onSelect={() => onSelect(video.file)} />
        ))}
      </div>
    </aside>
  );
}

function VideoRow({ video, selected, onSelect }: { video: Video; selected: boolean; onSelect: () => void }) {
  const version = latestVersion(video);
  const media = mediaOf(video);
  const details = video.missing ? "missing from folder" : version ? describe(media, video.file, version) : "";
  const src = version ? `/media/${encodeURIComponent(video.file)}?v=${version.v}` : null;

  return (
    <button className={`video-row${selected ? " on" : ""}${video.missing ? " missing" : ""}`} onClick={onSelect}>
      <div className={`thumb ${media}`}>
        {/* `#t=1` shows the frame at 1 s instead of a black first frame. */}
        {!video.missing && src && media === "video" && <video src={`${src}#t=1`} muted preload="metadata" />}
        {!video.missing && src && media === "image" && <img src={src} alt="" loading="lazy" draggable={false} />}
        {media === "audio" && <SoundIcon />}
        {media === "composition" && <CompositionIcon />}
      </div>
      <div className="meta">
        <span className="file mono">{video.file}</span>
        <span className="sub">{details}</span>
      </div>
      <NoteCountBadge video={video} />
    </button>
  );
}

/** "v2 · 0:24 · 16:9", "v1 · image · 1200×800", "v1 · sound · 0:12", "v3 · live Remotion · 2:39 · 9:16". */
function describe(media: Video["media"], file: string, version: Version): string {
  if (media === "image") return `v${version.v} · image${version.width ? ` · ${version.width}×${version.height}` : ""}`;
  if (media === "audio") return `v${version.v} · sound · ${shortTime(version.duration)}`;
  if (media === "composition") {
    const tool = compositionEngine(file) === "remotion" ? "Remotion" : "HyperFrames";
    return `v${version.v} · live ${tool} · ${shortTime(version.duration)} · ${aspectLabel(version.width, version.height)}`;
  }
  return `v${version.v} · ${shortTime(version.duration)} · ${aspectLabel(version.width, version.height)}`;
}

/** A composition (HyperFrames, Remotion), played live: a frame with a play mark. */
function CompositionIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M10 9.5v5l4.5-2.5z" />
    </svg>
  );
}

function SoundIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />
    </svg>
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
