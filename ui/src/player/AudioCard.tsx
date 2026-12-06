import { shortTime } from "../shared/format";

interface Props {
  fileName: string | null;
  codec: string | undefined;
  duration: number;
  playing: boolean;
  onTogglePlay: () => void;
}

/** What the stage shows for a sound: its name and length, and a big play button. The waveform is on the timeline. */
export function AudioCard({ fileName, codec, duration, playing, onTogglePlay }: Props) {
  const details = [codecLabel(codec), duration ? shortTime(duration) : null].filter(Boolean).join(" · ");
  return (
    <div className="audio-card">
      <button className={`audio-play${playing ? " playing" : ""}`} onClick={onTogglePlay} title="Play / pause (Space)">
        <svg viewBox="0 0 24 24">{playing ? <path d="M8 5v14M16 5v14" /> : <path d="M7 4.5v15l13-7.5z" className="solid" />}</svg>
      </button>
      <span className="audio-name mono">{fileName}</span>
      {details && <span className="audio-details">{details}</span>}
    </div>
  );
}

/** `pcm_s16le` → `WAV`, `mp3` → `MP3`, `vorbis` → `VORBIS`. */
function codecLabel(codec: string | undefined): string | null {
  if (!codec) return null;
  if (codec.startsWith("pcm_")) return "WAV";
  return codec.toUpperCase();
}
