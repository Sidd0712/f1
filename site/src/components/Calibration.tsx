export type CalBin = { lo: number; hi: number; n: number; predicted: number; observed: number; obsLo: number; obsHi: number };

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Reliability chart: each dot is a group of pre-race podium chances, placed at the average chance we gave (across)
 * and how often those drivers made the podium (up), with a 95% range. On the diagonal means the chances meant what they said.
 */
export function Calibration({ bins }: { bins: CalBin[] }) {
  const S = 300, P = 36, W = S + P + 12, H = S + P + 8;
  const x = (v: number) => P + v * S;
  const y = (v: number) => 8 + (1 - v) * S;
  const maxN = Math.max(...bins.map((b) => b.n), 1);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <figure className="calib">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Podium chances we gave against how often they came true: ${bins.map((b) => `${pct(b.predicted)} given, ${pct(b.observed)} happened`).join("; ")}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(0)} x2={x(1)} y1={y(t)} y2={y(t)} stroke="#ffffff12" />
            <line x1={x(t)} x2={x(t)} y1={y(0)} y2={y(1)} stroke="#ffffff12" />
            <text x={x(t)} y={H - 4} textAnchor="middle" className="tk">{pct(t)}</text>
            <text x={P - 8} y={y(t) + 4} textAnchor="end" className="tk">{pct(t)}</text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#ffffff55" strokeDasharray="4 4" />
        {bins.map((b, i) => (
          <g key={b.lo} className="drow" style={{ animationDelay: `${i * 60}ms` }}>
            <title>{`Chances of ${pct(b.lo)}–${pct(b.hi)}: ${b.n} drivers, average ${pct(b.predicted)} given, ${pct(b.observed)} made the podium (95% range ${pct(b.obsLo)}–${pct(b.obsHi)})`}</title>
            <line x1={x(b.predicted)} x2={x(b.predicted)} y1={y(b.obsLo)} y2={y(b.obsHi)} stroke="#1aa3cc88" strokeWidth={2} strokeLinecap="round" />
            <circle cx={x(b.predicted)} cy={y(b.observed)} r={3 + 5 * Math.sqrt(b.n / maxN)} fill="#1aa3cc" stroke="#111118" strokeWidth={2} />
          </g>
        ))}
      </svg>
      <figcaption>Across: the podium chance we gave. Up: how often it happened. Bigger dots hold more drivers; lines are 95% ranges. Dots near the dashed line mean the chances can be taken at face value.</figcaption>
    </figure>
  );
}
