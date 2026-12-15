export type DumbRow = { label: string; ours: number; base?: number | null; lo?: number; hi?: number; note?: string };

/**
 * One row per item: a grey mark for the baseline (or a grey band for a range) and a cyan dot for ours.
 * Values are fractions; `fmt` formats them; `scale` maps 0..1 onto the axis.
 */
export function Dumbbell({ rows, min, max, ticks, fmt, tip = fmt, scale = (v) => v, label, oursName, baseName }: {
  rows: DumbRow[]; min: number; max: number; ticks: number[]; fmt: (v: number) => string; tip?: (v: number) => string; scale?: (v: number) => number; label: string; oursName: string; baseName: string;
}) {
  const W = 520, L = 70, R = 16, ROW = 30, T = 8;
  const H = T + rows.length * ROW + 24;
  const x = (v: number) => L + ((scale(v) - scale(min)) / (scale(max) - scale(min))) * (W - L - R);
  return (
    <figure className="dumb">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={T} y2={H - 20} stroke="#ffffff12" />
            <text x={x(t)} y={H - 6} textAnchor="middle" className="tk">{fmt(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = T + i * ROW + ROW / 2;
          return (
            <g key={r.label} className="drow" style={{ animationDelay: `${i * 80}ms` }}>
              <rect x={0} y={y - ROW / 2} width={W} height={ROW} fill="transparent"><title>{`${r.label}: ${oursName} ${tip(r.ours)}${r.base != null ? `, ${baseName} ${tip(r.base)}` : ""}${r.lo != null && r.hi != null ? `, ${baseName} ${tip(r.lo)} to ${tip(r.hi)}` : ""}${r.note ? ` (${r.note})` : ""}`}</title></rect>
              <text x={L - 10} y={y + 4} textAnchor="end" className="lb">{r.label}</text>
              {r.lo != null && r.hi != null && <rect x={x(r.lo)} y={y - 5} width={Math.max(2, x(r.hi) - x(r.lo))} height={10} rx={4} fill="#8a8a9c55" />}
              {r.base != null && <line x1={x(r.base)} x2={x(r.ours)} y1={y} y2={y} stroke="#8a8a9c80" strokeWidth={2} />}
              {r.base != null && <circle cx={x(r.base)} cy={y} r={5} fill="#8a8a9c" stroke="#111118" strokeWidth={2} />}
              <circle cx={x(r.ours)} cy={y} r={6} fill="#1aa3cc" stroke="#111118" strokeWidth={2} />
            </g>
          );
        })}
      </svg>
      <figcaption><span><i className="o" />{oursName}</span><span><i className={rows.some((r) => r.lo != null) ? "b band" : "b"} />{baseName}</span></figcaption>
    </figure>
  );
}
