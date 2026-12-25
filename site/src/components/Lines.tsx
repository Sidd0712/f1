import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import "./lines.css";

export type Line = { code: string; name: string; color: string; vals: (number | null)[]; /** second car of a team: same colour, dashed */ dash?: boolean; /** points worth marking, by index */ marks?: number[] };

/** the drawn width in CSS pixels, so text and strokes stay the same size on every screen */
export function useWidth(fallback = 900) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** push labels apart so none overlap, keeping their order and staying inside [lo, hi] */
export function spread(ys: number[], gap: number, lo: number, hi: number): number[] {
  const idx = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b]);
  const out = [...ys];
  let prev = lo - gap;
  for (const i of idx) { out[i] = Math.max(out[i], prev + gap); prev = out[i]; }
  let next = hi + gap;
  for (const i of [...idx].reverse()) { out[i] = Math.min(out[i], next - gap); next = out[i]; }
  return out;
}

/**
 * Lines that end in their driver's name. The ones in `on` carry their team colour; the rest sit back in grey until
 * their name is pressed. Hover, drag or use the arrow keys to read one step at a time.
 */
export function Lines({ lines, on, onToggle, min, max, invert = false, ticks, fmt, xTick, step, bands = [], height, label, readout = 6, left = 34 }: {
  lines: Line[]; on: Set<string>; onToggle: (code: string) => void; min: number; max: number; invert?: boolean; ticks: number[];
  fmt: (v: number) => string; xTick: (i: number) => string | null; step: (i: number) => ReactNode; bands?: [number, number][]; height: (w: number) => number; label: string; readout?: number; /** room for the axis labels */ left?: number;
}) {
  const [box, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const clip = useId();
  const n = Math.max(...lines.map((l) => l.vals.length), 1);
  const H = height(w), L = left, R = 58, T = 10, B = 28;
  const x = (i: number) => L + (n > 1 ? i / (n - 1) : 0) * (w - L - R);
  const y = (v: number) => { const t = (v - min) / Math.max(max - min, 1e-9); return T + (invert ? t : 1 - t) * (H - T - B); };
  const ends = useMemo(() => lines.map((l) => { let i = l.vals.length - 1; while (i > 0 && l.vals[i] == null) i--; return i; }), [lines]);
  const labelY = spread(lines.map((l, k) => y(Math.max(min, Math.min(max, l.vals[ends[k]] ?? min)))), 13, T + 4, H - B);
  const path = (v: (number | null)[]) => {
    let d = "", pen = false;
    v.forEach((p, i) => { if (p == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(p).toFixed(1)}`; pen = true; });
    return d;
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    setAt(px > w - R + 6 ? null : Math.max(0, Math.min(n - 1, Math.round(((px - L) / (w - L - R)) * (n - 1)))));
  };
  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Escape") setAt(null);
    if (!d) return;
    e.preventDefault();
    setAt((v) => Math.max(0, Math.min(n - 1, v == null ? (d > 0 ? 0 : n - 1) : v + d)));
  };
  const drawn = lines.map((l, k) => ({ l, k, lit: on.has(l.code) })).sort((a, b) => Number(a.lit) - Number(b.lit));
  const rows = at == null ? [] : lines.filter((l) => on.has(l.code) && l.vals[at] != null).sort((a, b) => (invert ? 1 : -1) * (a.vals[at]! - b.vals[at]!)).slice(0, readout);
  return (
    <div className="ln" ref={box}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="group" aria-label={label} tabIndex={0} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
        {bands.map(([a, b]) => <rect key={a} className="ln-band" x={x(a - 0.5)} y={T} width={Math.max(x(b + 0.5) - x(a - 0.5), 2)} height={H - T - B} />)}
        {ticks.map((t) => <g key={t} className="ln-ax"><line x1={L} x2={w - R} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{fmt(t)}</text></g>)}
        {Array.from({ length: n }, (_, i) => { const t = xTick(i); return t && <text key={i} className="ln-x" x={x(i)} y={H - 8} textAnchor="middle">{t}</text>; })}
        {at != null && <line className="ln-cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
        <clipPath id={clip}><rect x={L} y={T - 3} width={w - L - R + 3} height={H - T - B + 6} /></clipPath>
        {drawn.map(({ l, k, lit }) => (
          <g key={l.code} className={lit ? "ln-s on" : "ln-s"} style={{ ["--c" as string]: l.color }}>
            <path clipPath={`url(#${clip})`} d={path(l.vals)} strokeDasharray={lit && l.dash ? "5 4" : undefined} />
            {lit && l.marks?.map((m) => l.vals[m] != null && l.vals[m]! >= min && l.vals[m]! <= max && <circle key={m} cx={x(m)} cy={y(l.vals[m]!)} r="3.5" className="ln-mark" />)}
            {lit && at != null && l.vals[at] != null && l.vals[at]! >= min && l.vals[at]! <= max && <circle cx={x(at)} cy={y(l.vals[at]!)} r="4.5" className="ln-dot" />}
            <g className="ln-end" role="button" tabIndex={0} aria-pressed={lit} aria-label={`${l.name}: ${lit ? "highlighted" : "not highlighted"}`}
              onClick={() => onToggle(l.code)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(l.code); } }}>
              <rect x={w - R + 4} y={labelY[k] - 7} width={R - 4} height="14" fill="transparent" />
              {lit && <rect className="ln-key" x={w - R + 10} y={labelY[k] - 5} width="3" height="10" rx="1.5" />}
              <text x={w - R + 18} y={labelY[k] + 4}>{l.code}</text>
            </g>
          </g>
        ))}
      </svg>
      {at != null && rows.length > 0 && (
        <div className="ln-tip" style={x(at) > w / 2 ? { right: w - x(at) + 14 } : { left: x(at) + 14 }}>
          <span>{step(at)}</span>
          {rows.map((l) => <p key={l.code}><i style={{ background: l.color }} />{l.code}<b>{fmt(l.vals[at]!)}</b></p>)}
        </div>
      )}
    </div>
  );
}
