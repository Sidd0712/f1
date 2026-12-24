import { useEffect, useMemo, useState } from "react";
import type { SiteIndex } from "../data";
import type { PodiumModel } from "../model/podium";
import { Skeleton } from "../components/Skeleton";
import { fullCalendar, TESTING } from "../season/calendar";
import { championship, type Championship } from "../season/championship";
import { aheadYear, seasonCalls, testingPhase } from "../season/forecast";
import { forecaster, type ExampleRun, type LastTesting, type Pace, type PaceBlock, type TeamPace } from "../season/pace";
import { ordinal } from "./Drivers";
import { titlePct } from "./TitleOdds";
import "./testing.css";

const GREY = "#8e8e93";
const Z = 1.2816; // 80% range
const COMPOUND: Record<string, string> = { S: "soft", M: "medium", H: "hard", I: "intermediate", W: "wet" };

const plus = (s: number) => (s < 0.005 ? "Quickest" : `+${s.toFixed(2)}s`);
const day = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const num = (n: number) => n.toLocaleString("en-GB");

function teamColors(index: SiteIndex): (team: string) => string {
  const years = Object.keys(index.teams).sort();
  const by: Record<string, string> = {};
  for (const y of years) for (const [name, t] of Object.entries(index.teams[y] ?? {})) by[name] = t.color;
  return (team) => by[team] ?? GREY;
}

/** long-run gap in seconds a lap: dot, and a line across its 80% range */
function Range({ t, max, color }: { t: TeamPace; max: number; color: string }) {
  if (t.longS == null) return <span className="tp-range none" aria-hidden="true"><em>No long runs</em></span>;
  const x = (v: number) => (Math.max(0, Math.min(max, v)) / max) * 100;
  const sd = t.longSd ?? 0;
  const lo = x(t.longS - Z * sd), hi = x(t.longS + Z * sd);
  return (
    <span className="tp-range" aria-hidden="true">
      <i className="tp-zero" />
      <i className="tp-band" style={{ left: `${lo}%`, width: `${Math.max(hi - lo, 0.5)}%` }} />
      <i className="tp-dot" style={{ left: `${x(t.longS)}%`, background: color }} />
    </span>
  );
}

function Mileage({ t, block }: { t: TeamPace; block: PaceBlock }) {
  const days = block.days ?? block.sessions.map((s, i) => ({ key: i, label: s, date: "" }));
  const daily = t.daily ?? [];
  const max = Math.max(1, ...block.teams.flatMap((x) => x.daily ?? []));
  return (
    <figure className="tp-miles" aria-label={`Laps per day: ${days.map((d, i) => `${d.label} ${daily[i] ?? 0}`).join(", ")}`}>
      {days.map((d, i) => (
        <span key={d.key} className="tp-mday">
          <span className="tp-mbar"><i style={{ height: `${((daily[i] ?? 0) / max) * 100}%` }} /></span>
          <b>{daily[i] ?? 0}</b>
          <small>{d.label.replace(/^Test (\d) · Day (\d)$/, "T$1 D$2").replace(/^Day /, "D")}</small>
        </span>
      ))}
    </figure>
  );
}

function Row({ t, rank, block, max, color, season }: { t: TeamPace; rank: number; block: PaceBlock; max: number; color: string; season?: { rank: number; of: number } }) {
  const [open, setOpen] = useState(false);
  const id = `tp-${t.team.replace(/\W+/g, "-")}`;
  const sd = t.longSd ?? 0;
  const label = t.longS != null
    ? `${t.team}: ${t.longS < 0.005 ? "quickest on long runs" : `${t.longS.toFixed(2)} seconds a lap off the quickest long runs`}, 80% range ${Math.max(0, t.longS - Z * sd).toFixed(2)} to ${(t.longS + Z * sd).toFixed(2)}`
    : `${t.team}: no long runs`;
  return (
    <li className={`tp${open ? " open" : ""}`}>
      <button className="tp-row" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} aria-label={label}>
        <span className="tp-rank">{rank}</span>
        <span className="tp-who">
          <span className="tp-name"><i style={{ background: color }} />{t.team}</span>
          <span className="tp-meta">{[t.drivers?.join(" · "), season ? `${ordinal(season.rank)} in the season` : null].filter(Boolean).join(" · ")}</span>
        </span>
        <Range t={t} max={max} color={color} />
        <span className="tp-val">{t.longS != null ? plus(t.longS) : "–"}</span>
        <span className="tp-one">{t.oneLapS != null ? plus(t.oneLapS) : "–"}</span>
        <span className="tp-laps">{num(t.laps)}</span>
      </button>
      {open && (
        <div className="tp-more" id={id}>
          <dl className="tp-facts">
            <div><dt>Long runs</dt><dd>{t.longS != null ? plus(t.longS) : "None"}</dd></div>
            {t.longS != null && <div><dt>80% range</dt><dd>{Math.max(0, t.longS - Z * sd).toFixed(2)}–{(t.longS + Z * sd).toFixed(2)}s</dd></div>}
            <div><dt>Best lap</dt><dd>{t.oneLapS != null ? plus(t.oneLapS) : "–"}</dd></div>
            <div><dt>Long runs counted</dt><dd>{t.longRuns ?? 0} · {num(t.runLaps)} laps</dd></div>
            {season && <div><dt>How the season went</dt><dd>{ordinal(season.rank)} of {season.of}</dd></div>}
          </dl>
          <Mileage t={t} block={block} />
        </div>
      )}
    </li>
  );
}

function Order({ block, color, title, season }: { block: PaceBlock; color: (t: string) => string; title: string; season?: Map<string, number> }) {
  const teams = block.teams;
  const max = Math.max(0.5, ...teams.map((t) => (t.longS ?? 0) + Z * (t.longSd ?? 0)));
  const of = season?.size ?? 0;
  return (
    <div className="panel tp-panel">
      <div className="tp-head" aria-hidden="true">
        <span>{title}</span>
        <span className="tp-scale"><em>Quickest</em><em>+{max.toFixed(1)}s</em></span>
        <span className="r">Long runs</span>
        <span className="r tp-one">Best lap</span>
        <span className="r tp-laps">Laps</span>
      </div>
      <ol className="tp-list">
        {teams.map((t, i) => <Row key={t.team} t={t} rank={i + 1} block={block} max={max} color={color(t.team)} season={season?.has(t.team) ? { rank: season.get(t.team)!, of } : undefined} />)}
      </ol>
    </div>
  );
}

/** one long run, as timed and once the fuel it carried is taken off */
function RunChart({ run }: { run: ExampleRun }) {
  const W = 320, H = 150, L = 40, R = 8, T = 12, B = 22;
  const all = [...run.raw, ...run.corrected];
  const hi = Math.ceil(Math.max(...all) * 2) / 2, lo = Math.floor(Math.min(...all) * 2) / 2;
  const x = (i: number) => L + (i / Math.max(run.raw.length - 1, 1)) * (W - L - R);
  const y = (v: number) => T + ((hi - v) / Math.max(hi - lo, 0.1)) * (H - T - B);
  const line = (vs: number[]) => vs.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const ticks = [lo, (lo + hi) / 2, hi];
  const fmt = (v: number) => `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`;
  return (
    <figure className="tp-run">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${run.driver}'s ${run.raw.length}-lap run on ${COMPOUND[run.compound] ?? run.compound}s: from ${fmt(run.raw[0])} as timed, ${fmt(run.corrected[0])} with the fuel taken off`}>
        {ticks.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text className="ax" x={L - 6} y={y(v) + 3} textAnchor="end">{fmt(v)}</text></g>)}
        <polyline className="raw" points={line(run.raw)} />
        <polyline className="fc" points={line(run.corrected)} />
        <text className="ax" x={L} y={H - 6}>Lap 1</text>
        <text className="ax" x={W - R} y={H - 6} textAnchor="end">Lap {run.raw.length}</text>
      </svg>
      <figcaption><span className="k raw">As timed</span><span className="k fc">Fuel taken off</span></figcaption>
    </figure>
  );
}

function Method({ block }: { block: PaceBlock }) {
  const ex = block.example;
  const c = block.compound ?? {};
  return (
    <>
      <h2>How we read testing</h2>
      <p>Raw testing times mostly show run plans. A car on a race run carries a full load of fuel and wears its tyres; a car on three-lap runs looks quick for free. So we only time long runs, five or more clean laps on one set of tyres, and take the fuel off.</p>
      {ex && (
        <>
          <RunChart run={ex} />
          <p className="tp-fine">{ex.driver}'s {ex.raw.length}-lap run on {COMPOUND[ex.compound] ?? ex.compound}s. It had to carry at least {ex.lapsOfFuel} laps of fuel, worth about {(ex.lapsOfFuel * (block.fuelPerLap ?? 0.036)).toFixed(1)}s on the first lap.</p>
        </>
      )}
      <p>Every long-run lap then goes into one fit that separates the car from the day (the track gets quicker through a test), the tyre and how fast it wears.{c.S != null && c.H != null ? ` On these laps a soft was worth ${Math.abs(c.S).toFixed(2)}s over a medium, a hard ${Math.abs(c.H).toFixed(2)}s slower.` : ""}</p>
      <p className="tp-fine">We assume each car carries only the fuel its run needed, about {((block.fuelPerLap ?? 0.036) * 1000).toFixed(0)} thousandths of a second a lap. Teams running heavier still look slower than they are, and nobody outside a team knows engine modes, so the range on each team is wide on purpose.</p>
    </>
  );
}

function Check({ last }: { last: LastTesting }) {
  const ck = last.check;
  if (!ck || ck.testing.rank == null) return null;
  const t = ck.testing, p = ck.prior;
  return (
    <>
      <h3>Did testing get {last.year} right?</h3>
      <p>We put each team's {last.year} testing gap next to how far off pole it qualified across the season{last.season ? ` (${last.season.races} races)` : ""}{p ? `, and did the same for simply carrying ${p.year}'s order over` : ""}.</p>
      <dl className="tp-check">
        <div><dt>Testing</dt><dd>{(t.mae).toFixed(2)}%</dd><small>average miss per team</small></div>
        {p && <div><dt>{p.year} order</dt><dd>{(p.mae).toFixed(2)}%</dd><small>average miss per team</small></div>}
      </dl>
      <p className="tp-fine">{last.year} brought all-new cars, which is when testing tells you most. Under stable rules last season's order holds up better, so testing moves the {last.year + 1} calls only part of the way.</p>
    </>
  );
}

type Move = { id: string; name: string; sub: string; color: string; before: number; after: number };

function OddsMoves({ rows, title }: { rows: Move[]; title: string }) {
  const max = Math.max(0.05, ...rows.flatMap((r) => [r.before, r.after]));
  return (
    <div className="panel tp-moves" role="table" aria-label={title}>
      <div className="mv head" role="row"><span role="columnheader">{title}</span><span role="columnheader">Before → now</span><span role="columnheader" className="r">Title</span></div>
      {rows.map((r) => {
        const up = r.after - r.before;
        return (
          <div className="mv" role="row" key={r.id}>
            <span role="cell" className="who"><i style={{ background: r.color }} /><span><b>{r.name}</b><small>{r.sub}</small></span></span>
            <span role="cell" className="bars" aria-label={`${titlePct(r.before)} before testing, ${titlePct(r.after)} now`}>
              <span className="track"><i className="was" style={{ width: `${(r.before / max) * 100}%` }} /><i className="now" style={{ width: `${(r.after / max) * 100}%`, background: r.color }} /></span>
            </span>
            <span role="cell" className="r pc"><b>{titlePct(r.after)}</b><small className={Math.abs(up) < 0.005 ? "" : up > 0 ? "up" : "down"}>{Math.abs(up) < 0.005 ? "no change" : `was ${titlePct(r.before)}`}</small></span>
          </div>
        );
      })}
    </div>
  );
}

/** the title odds with last season's form only, and with testing in: what testing changed */
function useMoves(model: PodiumModel | null, index: SiteIndex, pace: Pace | null, year: number | null, now: Date) {
  const [out, setOut] = useState<{ before: Championship; after: Championship } | null>(null);
  const on = !!(model && year && pace?.testing && pace.year === year);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const t = setTimeout(() => {
      const cal = fullCalendar(index.calendar);
      const f0 = forecaster(model!, null), f1 = forecaster(model!, pace);
      const c0 = seasonCalls(f0, cal, year!, null, now), c1 = seasonCalls(f1, cal, year!, null, now);
      if (!c0.length || !alive) return;
      const before = championship(c0, index.standings, { sims: 3000, seed: 7 });
      const after = championship(c1, index.standings, { sims: 3000, seed: 7, doubt: f1(c1[0].race).doubt });
      if (alive && before && after) setOut({ before, after });
    }, 0);
    return () => { alive = false; clearTimeout(t); };
  }, [on, model, index, pace, year]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

function lead(block: PaceBlock): string {
  const [a, b] = block.teams;
  if (!a || a.longS == null) return "Not enough long runs yet to rank the cars.";
  const gap = b?.longS != null ? b.longS - a.longS : null;
  return gap != null ? `${a.team} were quickest on long runs, ${gap.toFixed(2)}s a lap clear of ${b.team} once fuel and tyres are taken out.` : `${a.team} were quickest on long runs.`;
}

export function Testing({ index, model, pace, now = new Date() }: { index: SiteIndex; model: PodiumModel | null; pace: Pace | null; now?: Date }) {
  const cal = useMemo(() => fullCalendar(index.calendar), [index]);
  const year = aheadYear(cal, now);
  const color = useMemo(() => teamColors(index), [index]);
  const moves = useMoves(model, index, pace, year, now);
  if (!year) return <section><p className="sub">No season ahead in our data yet.</p></section>;
  const ph = testingPhase(year, now);
  const t = TESTING[year];
  const cur = pace?.year === year ? pace.testing : null;
  const last = pace?.last ?? null;
  const seasonRank = last?.season ? new Map(last.season.teams.map((x, i) => [x.team, i + 1])) : undefined;
  const laps = cur ? cur.teams.reduce((a, x) => a + x.laps, 0) : 0;
  const sub = cur
    ? `${t?.place ?? "Bahrain"} · ${cur.sessions.length} day${cur.sessions.length === 1 ? "" : "s"} · ${num(laps)} laps`
    : t ? `${t.place} · ${day(t.from)}–${day(t.to)} ${year}` : `${year} pre-season`;
  const status = cur
    ? ph.kind === "testing" ? `Day ${cur.sessions.length} is in. This updates after each day.` : null
    : ph.kind === "before" ? `The ${year} cars first run in ${ph.place} on ${day(ph.from)}, in ${ph.days} day${ph.days === 1 ? "" : "s"}.${last ? ` Until then, here's how ${last.year} testing read, and how the season went.` : ""}`
    : ph.kind === "testing" ? `Testing is running in ${ph.place}. The first day's laps land here the morning after.` : `Lap times from ${year} testing aren't in yet.`;
  const drv = (code: string) => model?.displayName(code) ?? code;
  const driverRows = (o: { before: Championship; after: Championship }): Move[] => o.after.drivers.slice(0, 8).map((d) => ({
    id: d.driver, name: drv(d.driver), sub: d.team, color: color(d.team), before: o.before.drivers.find((x) => x.driver === d.driver)?.title ?? 0, after: d.title,
  }));
  const teamRows = (o: { before: Championship; after: Championship }): Move[] => o.after.teams.slice(0, 6).map((x) => ({
    id: x.team, name: x.team, sub: o.after.drivers.filter((d) => d.team === x.team).slice(0, 2).map((d) => d.driver).join(" · "), color: color(x.team),
    before: o.before.teams.find((y) => y.team === x.team)?.title ?? 0, after: x.title,
  }));
  return (
    <section className="testing">
      <h1 className="ev">Testing <span>{sub}</span></h1>
      {cur && <p className="tp-lead">{lead(cur)}</p>}
      {status && <p className="tp-status">{status}</p>}
      <div className="tp-cols">
        <div className="tp-main">
          {cur && <Order block={cur} color={color} title={`${year} long-run pace, seconds a lap off the quickest`} />}
          {!cur && last && (
            <>
              <p className="tp-lead">{lead(last.testing)}</p>
              <Order block={last.testing} color={color} season={seasonRank} title={`${last.year} testing, seconds a lap off the quickest long runs`} />
            </>
          )}
          {!cur && !last && <div className="panel tp-empty"><p>No testing laps in our data yet. Each testing day's laps land here the morning after it runs.</p></div>}
          {(cur || last) && <p className="tp-foot">Long runs: fuel-corrected pace on 5+ clean laps, on a common tyre and track. The line is where the true gap sits 8 times in 10. Best lap: each team's quickest lap as it stands, with whatever fuel and engine mode it ran. Tap a team for laps per day.</p>}
          {cur && (
            <section className="tp-odds" aria-labelledby="tp-odds-h">
              <h2 id="tp-odds-h">What testing did to the title odds</h2>
              <p className="tp-p">The same {num(3000)} simulated seasons as the <a href="#/season">{year} page</a>, run once on {year - 1} form alone and once with testing blended in. Teams with plenty of clean long runs also get a narrower spread of season pace.</p>
              {moves ? (
                <div className="tp-mcols">
                  <OddsMoves rows={driverRows(moves)} title="Drivers" />
                  <OddsMoves rows={teamRows(moves)} title="Constructors" />
                </div>
              ) : <div className="tt-wait" aria-busy="true">Playing out the season twice…</div>}
            </section>
          )}
        </div>
        <aside className="panel tp-side">
          <Method block={cur ?? last?.testing ?? { sessions: [], teams: [], fuelPerLap: 0.036 }} />
          {last && <Check last={last} />}
        </aside>
      </div>
    </section>
  );
}

/** the nav shows Testing from a month before the test until the first race: the rest of the year it's a link from the season page */
export function testingTab(index: SiteIndex | null, now: Date): boolean {
  if (!index) return false;
  const cal = fullCalendar(index.calendar);
  const year = aheadYear(cal, now);
  const t = year ? TESTING[year] : null;
  if (!t) return false;
  const r1 = cal.filter((c) => c.year === year).sort((a, b) => a.round - b.round)[0];
  const end = r1?.sessions.race ? Date.parse(r1.sessions.race) : Date.parse(t.to) + 21 * 864e5;
  return now.getTime() >= Date.parse(t.from) - 30 * 864e5 && now.getTime() <= end;
}
