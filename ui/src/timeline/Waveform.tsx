/**
 * A sound's waveform, filling its box: one thin bar per peak, mirrored around the middle.
 * Drawn as a single SVG path, stretched to the box's width.
 */
export function Waveform({ peaks, className }: { peaks: Float32Array | null; className?: string }) {
  if (!peaks) return <div className={`waveform loading ${className ?? ""}`} />;
  const count = peaks.length;
  let path = "";
  for (let i = 0; i < count; i++) {
    // At least a hairline, so quiet parts still show where the sound is.
    const half = Math.max(0.6, peaks[i] * 48);
    path += `M${i + 0.5} ${50 - half}V${50 + half}`;
  }
  return (
    <svg className={`waveform ${className ?? ""}`} viewBox={`0 0 ${count} 100`} preserveAspectRatio="none" aria-hidden>
      <path d={path} />
    </svg>
  );
}
