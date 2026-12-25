import { useEffect, useMemo, useState } from "react";
import { loadScorecard, type Scorecard as Card, type ScoredRace, type SiteIndex } from "../data";
import { Skeleton } from "../components/Skeleton";
import "./scorecard.css";
import { League } from "../weekend/League";
import { readWatched } from "../weekend/state";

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

const dateOf = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : null);
const place = (f: number | null) => (f == null ? "DNF" : `P${f}`);

function RaceRow({ r, color, hidden, replay }: { r: ScoredRace; color: (d: string) => string; hidden: boolean; replay: boolean }) {
  const [shown, setShown] = useState(!hidden);
  const [open, setOpen] = useState(false);
  const id = `sr-${r.slug}`;
  const meta = [`Round ${r.round}`, dateOf(r.date)].filter(Boolean).join(" · ");
  return (
    <li className={`sr${open ? " open" : ""}`}>
      <button className="sr-row" aria-expanded={shown ? open : undefined} aria-controls={shown ? id : undefined}
        onClick={() => (shown ? setOpen(!open) : setShown(true))}>
        <span className="sr-main">
          <span className="sr-name">{r.race}</span>
          <span className="sr-meta">{meta}{r.source === "frozen" && <em> · Locked call</em>}</span>
          {shown ? (
            <span className="sr-picks" aria-label={`Our picks: ${r.picks.map((p) => `${p.driver} ${place(p.finish)}`).join(", ")}`}>
              {r.picks.map((p) => (
                <span key={p.driver} className={p.finish != null && p.finish <= 3 ? "hit" : "miss"} aria-hidden="true">
                  <i style={{ background: color(p.driver) }} />{p.driver} <b>{place(p.finish)}</b>
                </span>
              ))}
            </span>
          ) : <span className="sr-hide">Result hidden. Tap to show.</span>}
        </span>
        {shown && <span className="sr-score" aria-label={`${r.hits} of 3 on the podium`}>{r.hits}<small>/3</small></span>}
      </button>
      {shown && open && (
        <div className="sr-more" id={id}>
          <table>
            <thead><tr><th>Our pick</th><th>Chance</th><th>Finished</th></tr></thead>
            <tbody>{r.picks.map((p) => (
              <tr key={p.driver}><td><span><i style={{ background: color(p.driver) }} />{p.driver}</span></td><td>{pct(p.p)}</td><td>{place(p.finish)}</td></tr>
            ))}</tbody>
          </table>
          {r.surprise && <p>{r.surprise.driver} finished {place(r.surprise.finish)} from a {pct(r.surprise.p)} chance.</p>}
          <p>{r.brier < r.baseBrier ? "Our odds beat going by grid order." : "Grid order alone did better this time."}</p>
          {replay && <span className="sr-links"><a href={`#/scorecard/${r.slug}`}>Full debrief</a><a href={`#/replay/${r.slug}`}>Watch the replay</a></span>}
        </div>
      )}
    </li>
  );
}

function RaceList({ races, index, hidden, withLaps, byYear }: { races: ScoredRace[]; index: SiteIndex; hidden: (r: ScoredRace) => boolean; withLaps: Set<string>; byYear: boolean }) {
  const years = [...new Set(races.map((r) => r.year))];
  // the latest season is open; the rest wait behind their own row, so the page doesn't run to 150 races
  const [open, setOpen] = useState<Set<number>>(() => new Set(years.slice(0, 1)));
  const count = (y: number) => races.filter((r) => r.year === y).length;
  const shown = (y: number) => !byYear || open.has(y);
  return (
    <>
      {years.map((y) => (
        <section key={y} className="sc-year" aria-label={String(y)}>
          {byYear && <h3><button aria-expanded={shown(y)} onClick={() => { const n = new Set(open); if (!n.delete(y)) n.add(y); setOpen(n); }}>{y}<span>{races.filter((r) => r.year === y && !hidden(r)).reduce((a, r) => a + r.hits, 0)} of {3 * races.filter((r) => r.year === y && !hidden(r)).length} podium places, {count(y)} races</span></button></h3>}
          {shown(y) && <ul className="sc-races">{races.filter((r) => r.year === y).map((r) => (
            <RaceRow key={r.slug} r={r} color={colorOf(index, r.year)} hidden={hidden(r)} replay={withLaps.has(r.slug)} />
          ))}</ul>}
        </section>
      ))}
    </>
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
      <h1 className="ev">Scorecard <span>Every prediction, graded after the flag. <a href="#/about">How we know the numbers hold up</a></span></h1>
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
      <League races={data.races} hidden={(r) => recent(r) && !readWatched(r.slug)} color={(y) => colorOf(index, y)} />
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
        <div className="panel"><h2 className="sc-h">Race by race</h2><RaceList races={races} index={index} hidden={recent} withLaps={withLaps} byYear={year === "all"} /></div>
        <div className="panel side">
          <h2 className="sc-h">Are our percentages honest?</h2>
          {data.calibration.length ? <Calibration bins={data.calibration} /> : <p className="sub">Not enough graded races yet.</p>}
          <p className="note">Past races were predicted by a model trained only on earlier seasons, using the real grid. Locked calls were saved between qualifying and lights out and never changed.</p>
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
