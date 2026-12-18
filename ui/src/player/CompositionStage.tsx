import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { Box } from "../drawing/geometry";
import type { CompositionEngine } from "../model/media";
import { CompositionPlayable, type Playable, RemotionPlayable } from "./playable";

interface Props {
  /** Set to the player while it's on the page, so the rest of the page can play and seek it. */
  playerRef: RefObject<Playable | null>;
  /** The composition's page on NotVid's stage server, with `v=` for the version. */
  src: string;
  engine: CompositionEngine;
  fps: number;
  /** Where the picture goes, in stage pixels. */
  frameBox: Box;
  /** A click on the picture (with the select tool): play / pause. */
  onClick: () => void;
}

/**
 * A composition played live: a HyperFrames one by HyperFrames' own player, a Remotion one by
 * NotVid's player inside the project's build (in an <iframe>). The page keeps its own play bar
 * and drawing layer on top, so the players' controls and click-to-play are off, and the
 * players ignore the pointer.
 */
export function CompositionStage({ playerRef, src, engine, fps, frameBox, onClick }: Props) {
  const playable = useRef<CompositionPlayable | RemotionPlayable | null>(null);

  // A ref callback runs before any effect, so the page's clock finds the player when it starts.
  const attach = useCallback(
    (element: HTMLElement | null) => {
      const current = playable.current;
      const same = current && (current instanceof RemotionPlayable ? current.iframe : current.element) === element;
      if (element && !same) {
        current?.dispose();
        playable.current =
          element instanceof HTMLIFrameElement ? new RemotionPlayable(element) : new CompositionPlayable(element);
      }
      if (element) playerRef.current = playable.current;
    },
    [playerRef],
  );

  useEffect(() => {
    if (playable.current instanceof CompositionPlayable) playable.current.fps = fps;
  }, [fps]);

  // A new version: the player loads it, and is not ready until it says so.
  useEffect(() => playable.current?.reloading(), [src]);

  // Leaving the page (another file was picked): let go of the player.
  useEffect(
    () => () => {
      if (playerRef.current === playable.current) playerRef.current = null;
      playable.current?.dispose();
      playable.current = null;
    },
    [playerRef],
  );

  return (
    <div className="video composition" style={{ left: frameBox.x, top: frameBox.y, width: frameBox.w, height: frameBox.h }} onClick={onClick}>
      {engine === "remotion" ? (
        <iframe ref={attach} src={src} title="Remotion composition" allow="autoplay" />
      ) : (
        <hyperframes-player ref={attach} src={src} disable-click-to-play="" disable-fullscreen="" />
      )}
    </div>
  );
}
