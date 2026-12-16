import { useState } from "react";
import { wearAt, type Tyres } from "../strategy";
import "./tyrewear.css";

const NAME: Record<string, string> = { S: "Soft", M: "Medium", H: "Hard" };
const COLOR: Record<string, string> = { S: "var(--soft)", M: "var(--med)", H: "var(--hard)" };
const W = 320, H = 168, L = 34, R = 58, T = 10, B = 26;

/** time each compound loses as it ages here, fuel taken out; hover or drag for the figures at any tyre age */
export function TyreWear({ t }: { t: Tyres }) {
  const comps = (["S", "M", "H"] as const).filter((c) => t.compounds[c]);
  const maxX = Math.max(...comps.map((c) => t.compounds[c]!.maxAge));
  const maxY = Math.max(0.5, ...comps.map((c) => Math.max(...t.compounds[c]!.curve.map((p) => p[1]))));
  const yTop = Math.ceil(maxY * 2) / 2;
  const x = (a: number) => L + ((W - L - R) * a) / maxX;
  const y = (s: number) => T + (H - T - B) * (1 - Math.max(s, 0) / yTop);
  const [age, setAge] = useState<number | null>(null);
  // names sit in the right margin at each line's end height, nudged apart so they never overlap
  const labelY: Record<string, number> = {};
  const ends = comps.map((c) => { const w = t.compounds[c]!; return { c, y: y(w.curve[w.curve.length - 1]?.[1] ?? 0) }; }).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { labelY[e.c] = i ? Math.max(e.y, labelY[ends[i - 1].c] + 13) : e.y; });
  const yTicks = Array.from({ length: Math.round(yTop / 0.5) + 1 }, (_, i) => i * 0.5).filter((v, i, a) => a.length <= 5 || i % 2 === 0);
  const xTicks = [0, 10, 20, 30, 40].filter((v) => v <= maxX);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const a = Math.round((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / maxX));
    setAge(a >= 1 && a <= maxX ? a : null);
  };
  const readout = age == null
    ? "Hover or drag across the chart for the figures at any tyre age."
    : `After ${age} laps: ${comps.filter((c) => age <= t.compounds[c]!.maxAge).map((c) => `${NAME[c]} +${wearAt(t.compounds[c]!, age).toFixed(2)} s`).join(" · ") || "beyond the stints on record"}`;
  return (
    <figure className="tyrewear">
      <p className="tw-read" aria-live="polite">{readout}</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Seconds a lap slower than a new tyre, by tyre age, for each compound" onPointerMove={move} onPointerLeave={() => setAge(null)}>
        {yTicks.map((v) => (
          <g key={v}>
            <line className="tw-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
            <text className="tw-ax" x={L - 6} y={y(v) + 4} textAnchor="end">{v === 0 ? "0" : `+${v}`}</text>
          </g>
        ))}
        {xTicks.map((v) => <text key={v} className="tw-ax" x={x(v)} y={H - 8} textAnchor="middle">{v}</text>)}
        <text className="tw-ax" x={W - R + 8} y={H - 8}>laps old</text>
        {age != null && <line className="tw-cross" x1={x(age)} x2={x(age)} y1={T} y2={H - B} />}
        {comps.map((c) => {
          const w = t.compounds[c]!;
          const pts = [[0, 0], ...w.curve.filter((p) => p[0] <= w.maxAge)];
          const end = pts[pts.length - 1];
          return (
            <g key={c}>
              <polyline className="tw-line" points={pts.map(([a, s]) => `${x(a)},${y(s)}`).join(" ")} style={{ stroke: COLOR[c] }} />
              <circle cx={x(end[0])} cy={y(end[1])} r="3.5" style={{ fill: COLOR[c] }} className="tw-end" />
              {age != null && age <= w.maxAge && <circle cx={x(age)} cy={y(wearAt(w, age))} r="4" style={{ fill: COLOR[c] }} className="tw-end" />}
              <circle cx={W - R + 9} cy={labelY[c]} r="3" style={{ fill: COLOR[c] }} />
              <text className="tw-lab" x={W - R + 16} y={labelY[c] + 4}>{NAME[c]}</text>
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>Seconds a lap slower than a new tyre</caption>
        <thead><tr><th>Tyre age</th>{comps.map((c) => <th key={c}>{NAME[c]}</th>)}</tr></thead>
        <tbody>
          {[5, 10, 15, 20, 25, 30, 35, 40].filter((a) => a <= maxX).map((a) => (
            <tr key={a}><td>{a} laps</td>{comps.map((c) => <td key={c}>{a <= t.compounds[c]!.maxAge ? `+${wearAt(t.compounds[c]!, a).toFixed(2)} s` : "–"}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
