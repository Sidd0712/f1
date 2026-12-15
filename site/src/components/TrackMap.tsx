import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import tracks from "../tracks.json";
import type { Car } from "../data";
import { isNight, lapTime, sampleAt, tileUrl, tilesFor, trackGeo, type PosChunk, type PosIndex } from "../replay/track";

/** Rough lap time used to turn a gap to the leader into a distance along the lap, when real positions are missing. */
const LAP_S = 88;
const BOX: [number, number, number, number] = [-80, -80, 380, 250];
const calm = () => !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dataUrl = (p: string) => `${import.meta.env.BASE_URL}data/${p}`;

async function getJson<T>(p: string): Promise<T | null> {
  try {
    const r = await fetch(dataUrl(p));
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Real positions for a race (2023 onwards), loaded a 10-lap chunk at a time like the laps. */
function usePositions(slug: string | undefined, lap: number) {
  const [idx, setIdx] = useState<PosIndex | null>(null);
  const [chunks, setChunks] = useState<Record<number, PosChunk>>({});
  const asked = useRef(new Set<number>());
  useEffect(() => {
    setIdx(null);
    setChunks({});
    asked.current = new Set();
    if (slug) getJson<PosIndex>(`races/${slug}/pos.json`).then((x) => x && Array.isArray(x.t) && setIdx(x));
  }, [slug]);
  const k = idx ? Math.floor(Math.min(lap, idx.t.length - 2) / idx.chunk) : -1;
  useEffect(() => {
    if (!idx || !slug || k < 0 || asked.current.has(k)) return;
    asked.current.add(k);
    getJson<PosChunk>(`races/${slug}/pos-${k}.json`).then((c) => c && setChunks((m) => ({ ...m, [k]: c })));
  }, [idx, slug, k]);
  return { idx, chunks: Object.values(chunks) };
}

/**
 * Race time on screen. While playing, cars run the next lap over the lap's playback time, so they cross the line
 * as the board ticks over. A step or seek eases to the end of that lap; pausing leaves them where they are.
 */
function useRaceTime(t: number[] | null, lap: number, playing: boolean, speed: number) {
  const [tau, setTau] = useState(0);
  const live = useRef(0);
  const prev = useRef({ lap: -1, playing: false });
  useEffect(() => {
    if (!t) return;
    const was = prev.current;
    prev.current = { lap, playing };
    if (!playing && was.playing && was.lap === lap) return; // paused mid-lap: stay put
    const target = lapTime(t, playing ? lap + 1 : lap);
    const start = live.current;
    if (calm() || was.lap < 0 || Math.abs(target - start) < 1e-6) {
      live.current = target;
      setTau(target);
      return;
    }
    const dur = playing ? speed : 700;
    const ease = playing ? (x: number) => x : (x: number) => 1 - (1 - x) ** 3;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const x = Math.min(1, (now - t0) / dur);
      live.current = start + (target - start) * ease(x);
      setTau(live.current);
      if (x < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [t, lap, playing, speed]);
  return tau;
}

/**
 * The circuit seen from above at an angle, on satellite imagery when it's configured, with a dot per car.
 * Races from 2023 use real car positions; older ones place cars by gap to the leader.
 */
export function TrackMap({ circuit, cars, colors, lap, last, slug, playing = false, speed = 2000 }: { circuit: string; cars: Car[]; colors: Record<string, string>; lap: number; last: number; slug?: string; playing?: boolean; speed?: number }) {
  const d = (tracks as Record<string, string>)[circuit];
  const ref = useRef<SVGPathElement>(null);
  const [len, setLen] = useState(0);
  const uid = useId().replace(/:/g, "");
  useLayoutEffect(() => {
    const p = ref.current;
    setLen(p && typeof p.getTotalLength === "function" ? p.getTotalLength() : 0);
  }, [d]);
  const g = trackGeo(circuit);
  const tiles = useMemo(() => (g && tileUrl(0, 0, 0) ? tilesFor(g, BOX) : []), [g]);
  const sat = tiles.length > 0;
  const night = isNight(circuit);
  const { idx, chunks } = usePositions(slug, lap);
  const tau = useRaceTime(idx?.t ?? null, lap, playing, speed);
  const real = idx && chunks.length ? sampleAt(chunks, idx.hz, tau) : null;

  if (!d) return null;
  const running = cars.filter((c) => !c.out && c.pos != null).sort((a, b) => a.pos! - b.pos!);
  const at = (c: Car) => {
    if (!len || !ref.current) return null;
    if (real) {
      const s = real[c.d];
      return s == null ? null : ref.current.getPointAtLength(len * s);
    }
    const frac = (((c.lead ?? 0) / LAP_S) % 1 + 1) % 1;
    return ref.current.getPointAtLength(len * (1 - frac) % len);
  };
  const progress = last ? lap / last : 0;
  return (
    <div className={`trackmap${sat ? " sat" : ""}${night ? " night" : ""}${real ? " real" : ""}`} aria-label={`Track map, lap ${lap}`} role="img">
      <div className="tm-stage">
        <svg viewBox="-10 -10 320 190" className="tm-svg">
          {sat && (
            <>
              <defs>
                <radialGradient id={`f${uid}`} cx="50%" cy="50%" r="50%">
                  <stop offset="55%" stopColor="#fff" />
                  <stop offset="100%" stopColor="#000" />
                </radialGradient>
                <mask id={`m${uid}`} maskUnits="userSpaceOnUse" x={BOX[0]} y={BOX[1]} width={BOX[2] - BOX[0]} height={BOX[3] - BOX[1]}>
                  <rect x={BOX[0]} y={BOX[1]} width={BOX[2] - BOX[0]} height={BOX[3] - BOX[1]} fill={`url(#f${uid})`} />
                </mask>
              </defs>
              <g className="tm-sat" mask={`url(#m${uid})`}>
                {tiles.map((t) => (
                  <image key={`${t.z}/${t.x}/${t.y}`} href={tileUrl(t.z, t.x, t.y)!} x={t.sx} y={t.sy} width={t.size + 0.05} height={t.size + 0.05} preserveAspectRatio="none" />
                ))}
                <rect className="tm-tint" x={BOX[0]} y={BOX[1]} width={BOX[2] - BOX[0]} height={BOX[3] - BOX[1]} />
              </g>
            </>
          )}
          <path d={d} className="tm-glow" />
          <path d={d} className="tm-asphalt" />
          <path d={d} ref={ref} className="tm-line" pathLength={len ? undefined : 1000} />
          <path d={d} className="tm-done" pathLength={1} style={{ strokeDasharray: `${progress} 1` }} />
          {[...running].reverse().map((c) => {
            const pt = at(c);
            if (!pt) return null;
            return (
              <g key={c.d} className={`tm-car ${c.pos === 1 ? "lead" : ""}`} style={{ transform: `translate(${pt.x}px, ${pt.y}px)`, ["--tc" as string]: colors[c.d] ?? "#888" }}>
                <circle r={c.pos! <= 3 ? 4.4 : 3.2} />
                {c.pos! <= 3 && <text y={-8} textAnchor="middle">{c.d}</text>}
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
        <p>{real ? "Real car positions from OpenF1 timing data." : `Dots placed by gap to the leader, assuming an ${LAP_S}s lap.`}</p>
      </div>
      {sat && <small className="tm-credit">Imagery: Esri, Maxar, Earthstar Geographics · Powered by Esri</small>}
    </div>
  );
}
