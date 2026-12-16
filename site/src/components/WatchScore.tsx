import type { WatchRating } from "../data";
import { watchWord } from "../replay/watch";
import "./watch.css";

/** A race's watch score as a number on a thin ring: the ring fills to the score out of 10. */
export function WatchScore({ w, size = 36 }: { w: WatchRating; size?: number }) {
  const r = 15, c = 2 * Math.PI * r;
  const tone = w.score >= 9 ? "hi" : w.score >= 6.5 ? "mid" : "lo";
  return (
    <span className={`ws ${tone}`} style={{ width: size, height: size }} role="img" aria-label={`Worth watching: ${w.score.toFixed(1)} out of 10, ${watchWord(w.score).toLowerCase()}`}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r={r} className="track" />
        <circle cx="18" cy="18" r={r} className="fill" strokeDasharray={`${(c * w.score) / 10} ${c}`} transform="rotate(-90 18 18)" />
      </svg>
      <b className="num" aria-hidden="true">{w.score >= 10 ? "10" : w.score.toFixed(1)}</b>
    </span>
  );
}
