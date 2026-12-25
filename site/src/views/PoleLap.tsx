import { useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { loadPole, type PoleLap as Lap, type SiteIndex } from "../data";
import { useWidth } from "../components/Lines";
import { displayName } from "../model/podium";
import { mayBeUnseen } from "../weekend/state";
import "./polelap.css";

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, "0")}`;
const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
const PART = ["first", "middle", "final"];
/** the telemetry is good to about 0.03 s, so a stretch has to move more than that to count */
export const LEAST = 0.03;
export const ZONES = 10;

/** the lap cut into equal stretches, and how much the pole car gained (or gave back) in each */
export function zones(gap: number[], n = ZONES): { from: number; to: number; d: number }[] {
  const m = gap.length - 1;
  return Array.from({ length: n }, (_, i) => { const from = Math.round((i * m) / n), to = Math.round(((i + 1) * m) / n); return { from, to, d: Math.round(100 * (gap[to] - gap[from])) / 100 }; });
}

/** what decided it, from the official sector times */
export function poleLine(p: Lap, a: string, b: string): string {
  const by = Math.round(1000 * (p.time[1] - p.time[0])) / 1000;
  const won = p.sec.map((d, i) => ({ d, i })).sort((x, y) => y.d - x.d), best = won[0], worst = won[2];
  if (by === 0) return `${a} and ${b} set the same time to the thousandth, and ${a} did it first.`;
  if (worst.d >= 0) return `${a} was quicker in every sector, most of all the ${PART[best.i]} one, by ${best.d.toFixed(3)} s.`;
  if (worst.d > -LEAST) return `${a} made most of it in the ${PART[best.i]} sector: ${best.d.toFixed(3)} s.`;
  return `${a} made ${best.d.toFixed(3)} s in the ${PART[best.i]} sector and gave ${Math.abs(worst.d).toFixed(3)} s back in the ${PART[worst.i]} one.`;
}

export function PoleLapView({ laps, index }: { laps: Lap[]; index: SiteIndex }) {
  const [slug, setSlug] = useState(laps[0].slug);
  const [at, setAt] = useState<number | null>(null);
  const [box, w] = useWidth(700);
  const p = laps.find((l) => l.slug === slug) ?? laps[0];
  const year = p.slug.slice(0, 4);
  // only the 2026 cars run their batteries down like this; the few earlier cases have other causes
  const fade = Number(year) >= 2026 ? p.fade : [];
  const color = useMemo(() => { const m: Record<string, string> = {}; for (const t of Object.values(index.teams[year] ?? {})) for (const d of t.drivers) m[d] = t.color; return m; }, [index, year]);
  const [a, b] = p.who.map((c, i) => displayName(c, p.name[i]));
  const ca = color[p.who[0]] ?? "#64d2ff", cb = "#f5f5f7";
  const zs = zones(p.gap);
  const n = p.gap.length;
  const W = Math.max(...p.x), H = Math.max(...p.y);
  const seg = (i: number, j: number) => { let d = ""; for (let k = i; k <= j; k++) d += `${k === i ? "M" : "L"}${p.x[k]} ${p.y[k]}`; return d; };
  // the strip chart: seconds the pole car is ahead, and both speeds under it
  const GH = 150, SH = 96, L = 38, R = 10, x = (i: number) => L + (i / (n - 1)) * (w - L - R);
  const top = Math.max(...p.gap, 0.05), low = Math.min(...p.gap, 0), pad = (top - low) * 0.1;
  const y = (g: number) => 8 + ((top + pad - g) / (top - low + 2 * pad)) * (GH - 16);
  const vs = p.v.flat(), vlo = Math.min(...vs), vhi = Math.max(...vs), yv = (v: number) => GH + 14 + ((vhi - v) / (vhi - vlo)) * (SH - 14);
  const line = (v: number[], f: (z: number) => number) => v.map((z, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${f(z).toFixed(1)}`).join("");
  const step = [0.05, 0.1, 0.2, 0.5, 1].find((s) => (top - low) / s <= 4) ?? 2;
  const ticks = Array.from({ length: 12 }, (_, i) => (i - 5) * step).filter((t) => t >= low - pad && t <= top + pad);
  const move = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - L) / (w - L - R)) * (n - 1))))); };
  const key = (e: KeyboardEvent) => { const d = e.key === "ArrowRight" ? 2 : e.key === "ArrowLeft" ? -2 : 0; if (!d) return; e.preventDefault(); setAt((v) => Math.max(0, Math.min(n - 1, (v ?? 0) + d))); };
  const g = at == null ? null : p.gap[at];
  const ahead = (v: number) => (Math.abs(v) < 0.005 ? "Level" : `${last(v > 0 ? a : b)} ${Math.abs(v).toFixed(2)} s ahead`);
  return (
    <div className="panel pl">
      <div className="pl-say">
        <div>
          <h3>{p.time[1] - p.time[0] < 0.0005 ? `${a} and ${b}, level` : `${a} beat ${b} by ${(p.time[1] - p.time[0]).toFixed(3)} s`}</h3>
          <p>{poleLine(p, last(a), last(b))}</p>
        </div>
        {laps.length > 1 && <div className="dr-seg" role="group" aria-label="Season">{laps.map((l) => <button key={l.slug} aria-pressed={l.slug === p.slug} className={l.slug === p.slug ? "on" : ""} onClick={() => { setSlug(l.slug); setAt(null); }}>{l.slug.slice(0, 4)}</button>)}</div>}
      </div>
      <div className="pl-cols">
        <figure className="pl-map">
          <svg viewBox={`-50 -50 ${W + 100} ${H + 100}`} role="img" aria-label={`Track map in ${ZONES} stretches: ${zs.map((z, i) => `${i + 1}, ${Math.abs(z.d) < LEAST ? "level" : `${last(z.d > 0 ? a : b)} gained ${Math.abs(z.d).toFixed(2)} s`}`).join("; ")}`}>
            <path className="pl-bed" d={seg(0, n - 1)} />
            {zs.map((z) => <path key={z.from} className="pl-z" d={seg(z.from, z.to)} style={{ stroke: Math.abs(z.d) < LEAST ? "#8e8e9380" : z.d > 0 ? ca : cb }} />)}
            {fade.map(([i, j]) => <path key={i} className="pl-fade" d={seg(i, j)} />)}
            <circle className="pl-start" cx={p.x[0]} cy={p.y[0]} r="13" />
            {at != null && <circle className="pl-at" cx={p.x[at]} cy={p.y[at]} r="17" />}
          </svg>
          <figcaption>
            <span><i style={{ background: ca }} />{last(a)} gained</span><span><i style={{ background: cb }} />{last(b)} gained</span><span><i style={{ background: "#8e8e93" }} />Level</span>
            {fade.length > 0 && <span><i className="fd" />{last(a)} slowing at full throttle</span>}
          </figcaption>
        </figure>
        <div className="pl-strip" ref={box}>
          <p className="pl-read" aria-live="polite">{at == null || g == null ? <>Seconds {last(a)} is ahead, round the lap</> : <><b>{ahead(g)}</b> at {((p.km * at) / (n - 1)).toFixed(1)} km <span>{p.v[0][at]} and {p.v[1][at]} km/h</span></>}</p>
          <svg width={w} height={GH + SH + 22} viewBox={`0 0 ${w} ${GH + SH + 22}`} tabIndex={0} role="group" aria-label={`Gap round the lap. ${a} ${clock(p.time[0])}, ${b} ${clock(p.time[1])}. Use the arrow keys to move along it.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
            {ticks.map((t) => <g key={t} className={Math.abs(t) < 1e-9 ? "ax zero" : "ax"}><line x1={L} x2={w - R} y1={y(t)} y2={y(t)} /><text x={L - 7} y={y(t) + 4} textAnchor="end">{Math.abs(t) < 1e-9 ? "0" : `${t > 0 ? "+" : "−"}${Math.abs(t).toFixed(step < 0.1 ? 2 : 1)}`}</text></g>)}
            {p.lines.map((i) => <line key={i} className="sect" x1={x(i)} x2={x(i)} y1={6} y2={GH + SH} />)}
            {[0, ...p.lines].map((i, k) => <text key={k} className="axt" x={(x(i) + x([...p.lines, n - 1][k])) / 2} y={GH + SH + 17} textAnchor="middle">Sector {k + 1}</text>)}
            {fade.map(([i, j]) => <rect key={i} className="fadeb" x={x(i)} width={Math.max(x(j) - x(i), 2)} y={GH + 8} height={SH - 8} />)}
            <path className="gapl" d={line(p.gap, y)} style={{ stroke: ca }} />
            <path className="spd b" d={line(p.v[1], yv)} /><path className="spd" d={line(p.v[0], yv)} style={{ stroke: ca }} />
            <text className="axt" x={L - 7} y={GH + 24} textAnchor="end">km/h</text>
            {at != null && <><line className="cur" x1={x(at)} x2={x(at)} y1={6} y2={GH + SH} /><circle cx={x(at)} cy={y(p.gap[at])} r="4.5" style={{ fill: ca }} className="dot" /></>}
          </svg>
          <dl className="pl-times">
            {[0, 1].map((i) => <div key={i}><dt><i style={{ background: i ? cb : ca }} />{i ? b : a}</dt><dd>{clock(p.time[i])}</dd></div>)}
          </dl>
        </div>
      </div>
      <p className="cz-foot">Built from each car's speed and position about four times a second, tied to the official sector times. Good to about three hundredths of a second, so the map shows ten stretches rather than single corners.{fade.length > 0 ? " Slowing with the throttle flat is usually the battery running out on a 2026 car. That is our reading of the speed trace: the feed has no battery data." : ""}</p>
    </div>
  );
}

/** the pole lap band on a circuit's page */
export function PoleLapBand({ id, place, index, now = new Date() }: { id: string; place: string; index: SiteIndex; now?: Date }) {
  const [laps, setLaps] = useState<Lap[] | null>(null);
  useEffect(() => { let on = true; loadPole().then((d) => on && setLaps((d[id] ?? []).filter((l) => !mayBeUnseen(index, l.slug, now))), () => {}); return () => { on = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!laps?.length) return null;
  return (
    <section className="band" aria-labelledby="pl-h"><div className="wrapx">
      <div className="sh"><div><h2 id="pl-h">Where qualifying was won</h2><p>The two quickest qualifying laps at {place}, one on top of the other.</p></div></div>
      <PoleLapView laps={laps} index={index} />
    </div></section>
  );
}
