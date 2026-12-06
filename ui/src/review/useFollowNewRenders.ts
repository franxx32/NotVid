import { useEffect, useState } from "react";
import type { Version, Video } from "../api/types";
import { countMovedNotes } from "../model/notes";

export interface NewRenderNotice {
  file: string;
  v: number;
  /** Open notes that moved on the new version. */
  moved: number;
  /** No time map from the agent, so the moves are guesses. */
  unsure: boolean;
  /** The file is an image: notes are flagged because the picture changed shape, not its timing. */
  isImage: boolean;
}

/** How long the "now showing v3" notice stays up. */
const NOTICE_MS = 9000;

/**
 * A new render replaced the file on disk, and the old one can't be played any
 * more. So switch to it by itself, unless you are in the middle of a comment
 * (then the "changed on disk" banner offers Reload instead).
 */
export function useFollowNewRenders(options: {
  video: Video | null;
  newest: Version | undefined;
  isOutdated: boolean;
  isEditing: boolean;
  showVersion: (file: string, v: number) => void;
}) {
  const { video, newest, isOutdated, isEditing, showVersion } = options;
  const [notice, setNotice] = useState<NewRenderNotice | null>(null);

  useEffect(() => {
    if (!isOutdated || !video || !newest || isEditing) return;
    showVersion(video.file, newest.v);
    setNotice({ file: video.file, v: newest.v, moved: countMovedNotes(video, newest.v), unsure: !newest.timeMapSource, isImage: video.media === "image" });
  }, [isOutdated, video, newest, isEditing, showVersion]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return { notice, dismissNotice: () => setNotice(null) };
}
