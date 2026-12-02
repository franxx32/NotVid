import { useCallback, useEffect, useState } from "react";
import type { Video } from "../api/types";
import { isOpen, latestVersion } from "../model/notes";
import { loadSetting, saveSetting } from "../shared/storage";

/**
 * Which video is on screen, and which of its versions.
 *
 * The version stays the one you opened until it is switched on purpose
 * (`showVersion`), so a new render doesn't swap the picture mid-comment.
 */
export function useCurrentVideo(videos: Video[]) {
  const [file, setFile] = useState<string | null>(() => loadSetting("file"));
  /** Version shown per file. Missing = not opened yet. */
  const [shownVersions, setShownVersions] = useState<Record<string, number>>({});

  // Pick a video when there is none: the remembered one, else the first with open notes, else the first.
  useEffect(() => {
    if (!videos.length) return;
    if (file && videos.some((video) => video.file === file)) return;
    const withOpenNotes = videos.find((video) => video.notes.some(isOpen));
    setFile((withOpenNotes ?? videos[0]).file);
  }, [videos, file]);

  const video = videos.find((candidate) => candidate.file === file) ?? null;
  const newest = video ? latestVersion(video) : undefined;

  // Remember the version a video showed when it was first opened.
  useEffect(() => {
    if (video && newest && shownVersions[video.file] === undefined) {
      setShownVersions((shown) => ({ ...shown, [video.file]: newest.v }));
    }
  }, [video, newest, shownVersions]);

  const version = (video && video.versions.find((candidate) => candidate.v === shownVersions[video.file])) ?? newest;
  /** A newer render exists than the one on screen. */
  const isOutdated = !!(newest && version && newest.v !== version.v);

  const showVersion = useCallback((videoFile: string, v: number) => {
    setShownVersions((shown) => ({ ...shown, [videoFile]: v }));
  }, []);

  function choose(videoFile: string) {
    setFile(videoFile);
    saveSetting("file", videoFile);
  }

  return { file, video, version, newest, isOutdated, choose, showVersion };
}
