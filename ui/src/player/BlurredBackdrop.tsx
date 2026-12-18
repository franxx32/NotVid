import { type RefObject, useEffect, useRef } from "react";
import type { Playable } from "./playable";

/** How often the backdrop copies the picture while playing. */
const REFRESH_MS = 400;

/**
 * A tiny, blurred copy of the picture behind it (blurred by CSS), so a
 * vertical video sits on its own colours instead of black bars.
 */
export function BlurredBackdrop({ videoRef, playing, src }: { videoRef: RefObject<Playable | null>; playing: boolean; src: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const video = videoRef.current instanceof HTMLVideoElement ? videoRef.current : null;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!video || !canvas || !context) return;

    const copyPicture = () => {
      if (video.readyState >= 2) context.drawImage(video, 0, 0, canvas.width, canvas.height);
    };
    video.addEventListener("loadeddata", copyPicture);
    video.addEventListener("seeked", copyPicture);
    const timer = playing ? window.setInterval(copyPicture, REFRESH_MS) : 0;
    copyPicture();
    return () => {
      video.removeEventListener("loadeddata", copyPicture);
      video.removeEventListener("seeked", copyPicture);
      window.clearInterval(timer);
    };
  }, [videoRef, playing, src]);

  return <canvas ref={canvasRef} className="fill" width={32} height={18} />;
}
