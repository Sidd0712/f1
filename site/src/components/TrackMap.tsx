import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import tracks from "../tracks.json";
import type { Car } from "../data";
import trackmeta from "../trackmeta.json";
import { isNight, labelled, lapSeconds, lapTime, nextLeads, onOutline, pitShare, progress, raceClock, sampleAt, tileUrl, tilesFor, trackGeo, type PosChunk, type PosIndex, type TrackMeta } from "../replay/track";

/** A car's place in the running order at this instant: seconds behind the leader, and whether it's in the pit lane. */
export type LiveRow = { d: string; g: number; pit: boolean };

/** svg box the close-up imagery covers, and the much wider one the coarse imagery fills out to the screen edges */
const NEAR: [number, number, number, number] = [-80, -80, 380, 250];
/** the track itself, drawn from one zoom level sharper, so the close-up start of the intro and high-density screens stay crisp */
const CORE: [number, number, number, number] = [-30, -30, 330, 210];
/** what a screen shows around the close-up, tall phones included, at a middling zoom so it stays sharp */
const MID: [number, number, number, number] = [-280, -260, 600, 480];
const FAR: [number, number, number, number] = [-640, -560, 940, 760];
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
export function usePositions(slug: string | undefined, lap: number) {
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
  const list = useMemo(() => Object.values(chunks), [chunks]);
  return { idx, chunks: list };
}

/**
 * Race time on screen, in seconds since lights out. While playing it runs the lap at the chosen speed, so the
 * clock ticks like a race clock and cars cross the line as the board ticks over. A one-lap step eases there;
 * a bigger jump cuts straight to it; pausing leaves everything where it is.
 */
function useRaceTime(t: number[], lap: number, playing: boolean, lapMs: number) {
  const [tau, setTau] = useState(() => lapTime(t, lap));
  const live = useRef(tau);
  const prev = useRef({ lap: -1, playing: false });
  useEffect(() => {
    const was = prev.current;
    prev.current = { lap, playing };
    if (!playing && was.playing && was.lap === lap) return; // paused mid-lap: stay put
    const base = lapTime(t, lap);
    const target = lapTime(t, playing ? lap + 1 : lap);
    const lapLen = lapTime(t, lap + 1) - base || 90;
    let from = live.current;
    // first show, reduced motion, or a jump of more than a lap: cut straight to the start of this lap
    if (was.lap < 0 || calm() || Math.abs(from - base) > 1.2 * lapLen) {
      from = base;
      live.current = base;
      setTau(base);
    }
    if (Math.abs(target - from) < 1e-6) return;
    const dur = playing ? lapMs * Math.min(1, Math.max(0, (target - from) / lapLen)) : 700;
    const ease = playing ? (x: number) => x : (x: number) => 1 - (1 - x) ** 3;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const x = dur > 0 ? Math.min(1, (now - t0) / dur) : 1;
      live.current = from + (target - from) * ease(x);
      setTau(live.current);
      if (x < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [t, lap, playing, lapMs]);
  return tau;
}

/** svg units per screen pixel, so dots and labels keep a fixed on-screen size whatever the map's scale */
function useUnit(ref: RefObject<SVGSVGElement | null>, vbW: number, vbH: number, zoom: number) {
  const [u, setU] = useState(0.3);
  useLayoutEffect(() => {
    // measure the untransformed stage, not the svg, whose tilt and intro zoom would skew it
    const el = ref.current?.parentElement;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (w && h) setU(1 / (Math.min(w / vbW, h / vbH) * zoom));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, vbW, vbH, zoom]);
  return u;
}

const VB = { x: -10, y: -10, w: 320, h: 190 };
const ZOOM = 1.2;

/**
 * The circuit on satellite imagery (when configured), filling its container edge to edge, seen from above at an
 * angle, with a small glowing dot and a name per car. It flies in and draws the track on first show.
 * Races from 2023 use real car positions once a second; older ones run the cars round by their gap to the leader.
 */
export function TrackMap({ circuit, cars, next, colors, lap, times, real: pos, playing = false, lapMs = 4000, clockRef, pitLaps, onOrder, ghost, mine }: {
  circuit: string; cars: Car[]; next?: Car[]; colors: Record<string, string>; lap: number;
  /** leader lap-end times, real or synthetic */
  times: number[];
  real?: { idx: PosIndex; chunks: PosChunk[] } | null;
  playing?: boolean; lapMs?: number;
  /** a node whose text becomes the race clock, updated every frame without re-rendering the page */
  clockRef?: RefObject<HTMLElement | null>;
  /** each driver's out-laps (the lap flagged as a pit stop in the timing data) */
  pitLaps?: Record<string, number[]>;
  /** told the running order as it changes during the lap, so the board never disagrees with the map */
  onOrder?: (rows: LiveRow[]) => void;
  /** a hollow dot where this driver would rejoin after a stop, `lead` seconds behind the leader */
  ghost?: { d: string; lead: number } | null;
  /** the fan's own driver: always named, drawn on top */
  mine?: string;
}) {
  const d = (tracks as Record<string, string>)[circuit];
  const tm: TrackMeta = (trackmeta as Record<string, TrackMeta>)[circuit] ?? { dir: 1, sf: 0 };
  const ref = useRef<SVGPathElement>(null);
  const pitRef = useRef<SVGPathElement>(null);
  const [pitLen, setPitLen] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const [len, setLen] = useState(0);
  const uid = useId().replace(/:/g, "");
  useLayoutEffect(() => {
    const p = ref.current;
    setLen(p && typeof p.getTotalLength === "function" ? p.getTotalLength() : 0);
    const q = pitRef.current;
    setPitLen(q && typeof q.getTotalLength === "function" ? q.getTotalLength() : 0);
  }, [d, tm.pit?.d]);
  const g = trackGeo(circuit);
  const sat = !!(g && tileUrl(0, 0, 0));
  const near = useMemo(() => (g && sat ? tilesFor(g, NEAR) : []), [g, sat]);
  const core = useMemo(() => (g && sat ? tilesFor(g, CORE, 10) : []), [g, sat]);
  const mid = useMemo(() => (g && sat ? tilesFor(g, MID, 2.8) : []), [g, sat]);
  const far = useMemo(() => (g && sat ? tilesFor(g, FAR, 1) : []), [g, sat]);
  const night = isNight(circuit);
  const tau = useRaceTime(times, lap, playing, lapMs);
  const u = useUnit(svg, VB.w, VB.h, ZOOM);
  const realAt = pos && pos.chunks.length ? sampleAt(pos.chunks, pos.idx.hz, tau) : null;
  // the intro waits (briefly) for most of the close-up imagery, so the fly-in shows the place, not empty tiles
  const [phase, setPhase] = useState<"wait" | "intro" | "done">(() => (calm() ? "done" : "wait"));
  const loadedTiles = useRef(0);
  const onTile = useRef(() => {});
  onTile.current = () => {
    loadedTiles.current += 1;
    if (phase === "wait" && loadedTiles.current >= near.length + core.length) setPhase("intro");
  };
  useEffect(() => {
    if (phase === "wait") {
      const t = setTimeout(() => setPhase("intro"), sat ? 3000 : 0);
      return () => clearTimeout(t);
    }
    if (phase === "intro") {
      const t = setTimeout(() => setPhase("done"), 4200);
      return () => clearTimeout(t);
    }
  }, [phase, sat]);

  useEffect(() => {
    if (clockRef?.current) clockRef.current.textContent = raceClock(tau);
  });
  // tell the page the running order: at once when it changes, otherwise a few times a second for the gaps
  const told = useRef({ key: "", at: 0 });
  const liveRef = useRef<LiveRow[]>([]);
  useEffect(() => {
    if (!onOrder) return;
    const rows = [...liveRef.current].sort((a, b) => a.g - b.g);
    const key = rows.map((r) => r.d + (r.pit ? "*" : "")).join(",");
    const now = performance.now();
    if (key !== told.current.key || now - told.current.at > 400) {
      told.current = { key, at: now };
      onOrder(rows);
    }
  });

  // the imagery never changes while the race plays, so it isn't rebuilt every frame
  const satLayer = useMemo(() => !sat ? null : (
    <g className="tm-sat">
      <g className="tm-far">
        {[...far, ...mid].map((t) => (
          <image key={`${t.z}/${t.x}/${t.y}`} href={tileUrl(t.z, t.x, t.y)!} x={t.sx} y={t.sy} width={t.size + 0.2} height={t.size + 0.2} preserveAspectRatio="none" />
        ))}
      </g>
      <g mask={`url(#m${uid})`}>
        {near.map((t) => (
          <image key={`${t.z}/${t.x}/${t.y}`} onLoad={() => onTile.current()} onError={() => onTile.current()} href={tileUrl(t.z, t.x, t.y)!} x={t.sx} y={t.sy} width={t.size + 0.05} height={t.size + 0.05} preserveAspectRatio="none" />
        ))}
      </g>
      <g mask={`url(#c${uid})`}>
        {core.map((t) => (
          <image key={`${t.z}/${t.x}/${t.y}`} onLoad={() => onTile.current()} onError={() => onTile.current()} href={tileUrl(t.z, t.x, t.y)!} x={t.sx} y={t.sy} width={t.size + 0.03} height={t.size + 0.03} preserveAspectRatio="none" />
        ))}
      </g>
      <rect className="tm-tint" x={FAR[0]} y={FAR[1]} width={FAR[2] - FAR[0]} height={FAR[3] - FAR[1]} />
    </g>
  ), [sat, near, core, mid, far, uid]);

  if (!d) return null;
  const running = cars.filter((c) => !c.out && c.pos != null).sort((a, b) => a.pos! - b.pos!);
  const nextLead = nextLeads(lap, next, running.map((c) => c.d), times);
  const point = (s: number) => (ref.current && len ? ref.current.getPointAtLength(len * s) : null);
  const onPit = (share: number) => (pitRef.current && pitLen ? pitRef.current.getPointAtLength(pitLen * share) : null);
  const live: LiveRow[] = [];
  const placed = running.flatMap((c) => {
    const { x, g } = progress(tau, times, lap, c.lead ?? 0, nextLead.get(c.d) ?? null);
    const s = realAt ? realAt[c.d] : onOutline(tm, x);
    // in the pits when this car's out-lap starts at the line it's nearest to, and it's on the pit lane's stretch
    const share = s == null ? null : pitShare(tm, s);
    const pit = share != null && !!pitLaps?.[c.d]?.includes(Math.round(x) + 1);
    live.push({ d: c.d, g, pit });
    const pt = s == null ? null : pit ? onPit(share!) ?? point(s) : point(s);
    return pt ? [{ c, x: pt.x, y: pt.y, pit, s, g }] : [];
  });
  // the rejoin point sits that many seconds of lap behind the car it comes out behind, wherever that car really is
  const ghostAt = (() => {
    if (!ghost) return null;
    const ahead = placed.filter((p) => p.c.d !== ghost.d && p.g <= ghost.lead && p.s != null).sort((a, b) => b.g - a.g)[0];
    const lapLen = lapSeconds(times, lap) || 90;
    const s = ahead ? ((((ahead.s! - tm.dir * (ghost.lead - ahead.g) / lapLen) % 1) + 1) % 1) : onOutline(tm, progress(tau, times, lap, ghost.lead, null).x);
    return point(s);
  })();
  liveRef.current = live;
  const named = labelled(placed.map((p) => ({ d: p.c.d, x: p.x, y: p.y })), 30 * u, 13 * u);
  const sf0 = point(tm.sf), sf1 = point((tm.sf + 0.004) % 1);
  const sfAngle = sf0 && sf1 ? (Math.atan2(sf1.y - sf0.y, sf1.x - sf0.x) * 180) / Math.PI : 0;
  const R = 3.4 * u;

  return (
    <>
    <div className={`trackmap${sat ? " sat" : ""}${night ? " night" : ""}${phase === "done" ? "" : ` ${phase}`}`} aria-label={`Track map, lap ${lap}`} role="img">
      <div className="tm-stage">
        <svg ref={svg} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="tm-svg">
          <defs>
            {Object.entries(colors).map(([code, col]) => (
              <radialGradient key={code} id={`h${uid}${code}`}>
                <stop offset="0" stopColor={col} stopOpacity=".85" />
                <stop offset=".35" stopColor={col} stopOpacity=".35" />
                <stop offset="1" stopColor={col} stopOpacity="0" />
              </radialGradient>
            ))}
            {sat && (
              <>
                <radialGradient id={`f${uid}`} cx="50%" cy="50%" r="50%">
                  <stop offset="50%" stopColor="#fff" />
                  <stop offset="100%" stopColor="#000" />
                </radialGradient>
                <mask id={`m${uid}`} maskUnits="userSpaceOnUse" x={NEAR[0]} y={NEAR[1]} width={NEAR[2] - NEAR[0]} height={NEAR[3] - NEAR[1]}>
                  <rect x={NEAR[0]} y={NEAR[1]} width={NEAR[2] - NEAR[0]} height={NEAR[3] - NEAR[1]} fill={`url(#f${uid})`} />
                </mask>
                <radialGradient id={`cf${uid}`} cx="50%" cy="50%" r="50%">
                  <stop offset="70%" stopColor="#fff" />
                  <stop offset="100%" stopColor="#000" />
                </radialGradient>
                <mask id={`c${uid}`} maskUnits="userSpaceOnUse" x={CORE[0]} y={CORE[1]} width={CORE[2] - CORE[0]} height={CORE[3] - CORE[1]}>
                  <rect x={CORE[0]} y={CORE[1]} width={CORE[2] - CORE[0]} height={CORE[3] - CORE[1]} fill={`url(#cf${uid})`} />
                </mask>
              </>
            )}
          </defs>
          {satLayer}
          <path d={d} className="tm-glow" />
          <path d={d} className="tm-asphalt" />
          <path d={d} ref={ref} className="tm-line" />
          <path d={d} className="tm-draw" pathLength={1} />
          {tm.pit && <path d={tm.pit.d} ref={pitRef} className="tm-pitlane" />}
          {sf0 && (
            <g className="tm-sf" transform={`translate(${sf0.x} ${sf0.y}) rotate(${sfAngle})`}>
              <rect x={-0.6 * u * 2} y={-9 * u} width={2.4 * u} height={18 * u} />
            </g>
          )}
          {ghostAt && ghost && (
            <g className="tm-ghost" transform={`translate(${ghostAt.x} ${ghostAt.y})`} style={{ ["--tc" as string]: colors[ghost.d] ?? "#888" }}>
              <circle r={R * 2.3} strokeWidth={1.8 * u} strokeDasharray={`${2.4 * u} ${1.6 * u}`} />
              <text x={R * 2.3 + 4 * u} y={3.6 * u} fontSize={11.5 * u} strokeWidth={3 * u}>{ghost.d} out here</text>
            </g>
          )}
          <g className="tm-cars">
            {[...placed].reverse().sort((a, b) => Number(a.c.d === mine) - Number(b.c.d === mine)).map(({ c, x, y, pit }) => {
              const lead = c.pos === 1;
              return (
                <g key={c.d} className={`tm-car${lead ? " lead" : ""}${pit ? " pit" : ""}${c.d === mine ? " mine" : ""}`} transform={`translate(${x} ${y})`} style={{ ["--tc" as string]: colors[c.d] ?? "#888", ["--i" as string]: c.pos }}>
                  <circle className="halo" r={R * 4.2} fill={`url(#h${uid}${c.d})`} />
                  <circle className="dot" r={c.d === mine ? R * 1.35 : R} strokeWidth={0.9 * u} />
                  {(named.has(c.d) || pit || c.d === mine) && <text x={R + 4 * u} y={3.6 * u} fontSize={11.5 * u} strokeWidth={3 * u}>{c.d}{pit && <tspan className="pit-tag" dx={3 * u}>PIT</tspan>}</text>}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <div className="tm-shade" aria-hidden="true" />
    </div>
    {sat && <small className="tm-credit">Imagery: Esri, Maxar, Earthstar Geographics · Powered by Esri</small>}
    </>
  );
}
