import { useLayoutEffect, useRef, useState } from "react";
import tracks from "../tracks.json";
import type { Car } from "../data";

/** Rough lap time used to turn a gap to the leader into a distance along the lap. */
const LAP_S = 88;

/**
 * The circuit seen from above at an angle, with a dot per car placed by its gap to the leader.
 * The leader sits at the start of the drawn outline; everyone else trails by gap / lap time.
 */
export function TrackMap({ circuit, cars, colors, lap, last }: { circuit: string; cars: Car[]; colors: Record<string, string>; lap: number; last: number }) {
  const d = (tracks as Record<string, string>)[circuit];
  const ref = useRef<SVGPathElement>(null);
  const [len, setLen] = useState(0);
  useLayoutEffect(() => {
    const p = ref.current;
    setLen(p && typeof p.getTotalLength === "function" ? p.getTotalLength() : 0);
  }, [d]);
  if (!d) return null;
  const running = cars.filter((c) => !c.out && c.pos != null).sort((a, b) => a.pos! - b.pos!);
  const at = (c: Car) => {
    if (!len || !ref.current) return null;
    const frac = (((c.lead ?? 0) / LAP_S) % 1 + 1) % 1;
    const pt = ref.current.getPointAtLength(len * (1 - frac) % len);
    return pt;
  };
  const progress = last ? lap / last : 0;
  return (
    <div className="trackmap" aria-label={`Track map, lap ${lap}`} role="img">
      <div className="tm-stage">
        <svg viewBox="-10 -10 320 190" className="tm-svg">
          <path d={d} className="tm-glow" />
          <path d={d} className="tm-asphalt" />
          <path d={d} ref={ref} className="tm-line" pathLength={len ? undefined : 1000} />
          <path d={d} className="tm-done" pathLength={1} style={{ strokeDasharray: `${progress} 1` }} />
          {[...running].reverse().map((c) => {
            const pt = at(c);
            if (!pt) return null;
            return (
              <g key={c.d} className={`tm-car ${c.pos === 1 ? "lead" : ""}`} style={{ transform: `translate(${pt.x}px, ${pt.y}px)`, ["--tc" as string]: colors[c.d] ?? "#888" }}>
                <circle r={c.pos! <= 3 ? 5 : 3.6} />
                {c.pos! <= 3 && <text y={-9} textAnchor="middle">{c.d}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="tm-side">
        <span className="tm-k">Lap</span>
        <b className="num">{lap}<small>/{last}</small></b>
        <ol>
          {running.slice(0, 3).map((c) => <li key={c.d} style={{ ["--tc" as string]: colors[c.d] ?? "#888" }}><span className="num">P{c.pos}</span><b>{c.d}</b><small className="num">{c.pos === 1 ? "Leader" : `+${(c.lead ?? 0).toFixed(1)}s`}</small></li>)}
        </ol>
        <p>Dots placed by gap to the leader, assuming an {LAP_S}s lap.</p>
      </div>
    </div>
  );
}
