import { useEffect, useMemo, useState } from "react";
import { loadScorecard, type Scorecard as Card, type ScoredRace, type SiteIndex } from "../data";
import { Skeleton } from "../components/Skeleton";
import "./scorecard.css";

const pct = (v: number) => (v > 0 && v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);
const DAY = 86400e3;

// share of the grid-slot baseline's error that the model removes (Brier skill score)
export const skill = (brier: number, base: number) => (base > 0 ? 1 - brier / base : 0);

export function colorOf(index: SiteIndex, year: number) {
  const teams = index.teams[String(year)] ?? {};
  const map: Record<string, string> = {};
  for (const t of Object.values(teams)) for (const d of t.drivers) map[d] = t.color;
  return (d: string) => map[d] ?? "#888888";
}

function Calibration({ bins }: { bins: Card["calibration"] }) {
  const W = 300, H = 230, P = 46, R = 16;
  const x = (v: number) => P + v * (W - P - R);
  const y = (v: number) => H - P - v * (H - P - 10);
  const maxN = Math.max(...bins.map((b) => b.n), 1);
  return (
    <figure className="calib">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Predicted podium chance against how often it happened">
        {[0, 0.5, 1].map((t) => (
          <g key={t} className="ax">
            <line x1={x(0)} x2={x(1)} y1={y(t)} y2={y(t)} />
            <text x={P - 6} y={y(t) + 4} textAnchor="end">{pct(t)}</text>
            <text x={x(t)} y={H - P + 16} textAnchor="middle">{pct(t)}</text>
          </g>
        ))}
        <line className="ideal" x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} />
        {bins.map((b) => (
          <g key={b.lo} className="pt" tabIndex={0}>
            <circle cx={x(b.predicted)} cy={y(b.observed)} r={4 + 6 * Math.sqrt(b.n / maxN)} />
            <title>{`We said ${pct(b.lo)}–${pct(b.hi)} (avg ${pct(b.predicted)}): it happened ${pct(b.observed)} of ${b.n} times`}</title>
          </g>
        ))}
        <text className="axl" x={x(0.5)} y={H - 2} textAnchor="middle">What we said</text>
        <text className="axl" transform={`translate(12 ${y(0.5)}) rotate(-90)`} textAnchor="middle">What happened</text>
      </svg>
      <figcaption>Dots on the dashed line mean our percentages are honest. Bigger dots hold more predictions.</figcaption>
      <details>
        <summary>See the numbers</summary>
        <table>
          <thead><tr><th>We said</th><th>Average</th><th>Happened</th><th>Predictions</th></tr></thead>
          <tbody>{bins.map((b) => <tr key={b.lo}><td>{pct(b.lo)}–{pct(b.hi)}</td><td>{pct(b.predicted)}</td><td>{pct(b.observed)}</td><td>{b.n}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

function RaceRow({ r, color, hidden, replay }: { r: ScoredRace; color: (d: string) => string; hidden: boolean; replay: boolean }) {
  const [shown, setShown] = useState(!hidden);
  const better = r.brier < r.baseBrier;
  return (
    <li className="sr">
      <div className="sr-h">
        {replay ? <a href={`#/replay/${r.slug}`}><b>{r.race}</b></a> : <b>{r.race}</b>}
        <span className="yr">{r.year}</span>
        <span className={`src ${r.source}`}>{r.source === "frozen" ? "Locked before the race" : "Backtest"}</span>
      </div>
      {!shown ? (
        <button className="spoil" onClick={() => setShown(true)}>Show how we did (spoiler)</button>
      ) : (
        <>
          <ol className="picks" aria-label="Our top three picks">
            {r.picks.map((p) => {
              const hit = p.finish != null && p.finish <= 3;
              return (
                <li key={p.driver} className={hit ? "hit" : "miss"}>
                  <i style={{ background: color(p.driver) }} />
                  <b>{p.driver}</b>
                  <span>{pct(p.p)}</span>
                  <em>{hit ? `✓ P${p.finish}` : `✗ ${p.finish != null ? `P${p.finish}` : "DNF"}`}</em>
                </li>
              );
            })}
          </ol>
          <p className="verdict">
            <b>{r.hits} of 3</b> on the podium. {better ? <span className="up">Beat the grid</span> : <span className="dn">Grid did better</span>} this time.
            {r.surprise && <> Nobody saw <b>{r.surprise.driver}</b> coming: just {pct(r.surprise.p)} from us, then P{r.surprise.finish}.</>}
          </p>
        </>
      )}
    </li>
  );
}

export function ScorecardView({ data, index, now = new Date() }: { data: Card; index: SiteIndex; now?: Date }) {
  const years = data.seasons.map((s) => s.year);
  const [year, setYear] = useState<number | "all">("all");
  const pool = data.seasons.filter((s) => year === "all" || s.year === year);
  const n = pool.reduce((a, s) => a + s.races, 0);
  const hits = pool.reduce((a, s) => a + s.hits, 0);
  const brier = pool.reduce((a, s) => a + s.brier * s.races, 0) / Math.max(n, 1);
  const base = pool.reduce((a, s) => a + s.baseBrier * s.races, 0) / Math.max(n, 1);
  const races = useMemo(() => data.races.filter((r) => year === "all" || r.year === year).slice().reverse(), [data, year]);
  const frozen = data.races.filter((r) => r.source === "frozen");
  const recent = (r: ScoredRace) => r.date != null && now.getTime() - new Date(r.date + "T12:00:00Z").getTime() < 7 * DAY;
  const sk = skill(brier, base);
  const withLaps = new Set(index.races.filter((r) => r.hasLaps).map((r) => r.slug));
  return (
    <section className="score">
      <h1 className="ev">Scorecard <span>Every prediction, graded after the flag</span></h1>
      {data.pending.map((p) => {
        const color = colorOf(index, p.year);
        return (
          <div key={p.slug} className="panel locked">
            <span className="src frozen">Locked {p.frozenAt ? new Date(p.frozenAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span>
            <h2>{p.race}: our call</h2>
            <ol className="picks">{p.picks.map((x) => <li key={x.driver}><i style={{ background: color(x.driver) }} /><b>{x.driver}</b><span>{pct(x.p)}</span></li>)}</ol>
            <p className="sub">Graded here after the race. No edits once it's locked.</p>
          </div>
        );
      })}
      <div className="chips" role="group" aria-label="Season">
        {(["all", ...years] as const).map((y) => (
          <button key={y} aria-pressed={year === y} className={year === y ? "on" : ""} onClick={() => setYear(y)}>{y === "all" ? "All seasons" : y}</button>
        ))}
      </div>
      <div className="tiles">
        <div className="panel tile"><small>Podium places called</small><b>{n ? pct(hits / (3 * n)) : "–"}</b><span>{hits} of {3 * n} across {n} race{n === 1 ? "" : "s"}</span></div>
        <div className="panel tile"><small>Better than the grid</small><b className={sk > 0 ? "up" : "dn"}>{sk > 0 ? "+" : ""}{Math.round(sk * 100)}%</b><span>less error than going by grid slot</span></div>
        <div className="panel tile"><small>Locked before the race</small><b>{frozen.length}</b><span>{frozen.length ? "graded live calls" : "first one locks after the next qualifying"}</span></div>
      </div>
      <div className="scols">
        <div className="panel"><h2 className="sc-h">Race by race</h2><ul className="sc-races">{races.map((r) => <RaceRow key={r.slug} r={r} color={colorOf(index, r.year)} hidden={recent(r)} replay={withLaps.has(r.slug)} />)}</ul></div>
        <div className="panel side">
          <h2 className="sc-h">Are our percentages honest?</h2>
          {data.calibration.length ? <Calibration bins={data.calibration} /> : <p className="sub">Not enough graded races yet.</p>}
          <p className="note">"Backtest" races were predicted by a model trained only on earlier seasons, using the real grid. "Locked" races were saved between qualifying and lights out and never changed.</p>
        </div>
      </div>
    </section>
  );
}

export function Scorecard({ index, now }: { index: SiteIndex; now?: Date }) {
  const [data, setData] = useState<Card | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { loadScorecard().then(setData, () => setErr(true)); }, []);
  if (err) return <p className="sub">The scorecard isn't available yet. It appears after the next data export.</p>;
  if (!data) return <Skeleton />;
  return <ScorecardView data={data} index={index} now={now} />;
}
