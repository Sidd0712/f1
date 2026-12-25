import { useEffect, useMemo, useState } from "react";
import { loadCraft, loadSeasons, type Craft as Row, type SiteIndex } from "../data";
import type { SeasonRaces } from "../season/scoring";
import { displayName } from "../model/podium";
import { mineKind, useMine } from "../mine";
import { shortTeam } from "../names";
import { readWatched, GATE_DAYS } from "../weekend/state";
import "./craft.css";

type Metric = { k: string; label: string; says: string; of: (r: Row) => number; from: (r: Row) => boolean; fmt: (v: number) => string; side: (r: Row) => string; note: string };
const sign = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;
const half = (r: Row, most: number) => r.races >= most / 3;

const METRICS: Metric[] = [
  { k: "start", label: "Starts", says: "gained the most on lap 1", of: (r) => r.start / Math.max(r.starts, 1), from: (r) => r.starts >= 3, fmt: (v) => sign(v), side: (r) => `${sign(r.start, 0)} over ${r.starts} starts`, note: "Average places won or lost on lap 1, counted among the cars that came round. Starting further back leaves more places to win." },
  { k: "made", label: "Overtakes", says: "passed the most cars", of: (r) => r.made / Math.max(r.races, 1), from: () => true, fmt: (v) => v.toFixed(1), side: (r) => `${r.made} made, ${r.lost} lost`, note: "On-track passes a race: ahead at the end of a lap after being behind at the end of the one before, with no pit stop and no safety car. Fast cars at the front have nobody to pass." },
  { k: "gained", label: "Places gained", says: "climbed the furthest by the flag", of: (r) => r.gained / Math.max(r.finishes, 1), from: (r) => r.finishes >= 3, fmt: (v) => sign(v), side: (r) => `${r.finishes} finishes`, note: "Average places between the grid and the flag, in races the driver finished. Other cars retiring counts as places gained." },
  { k: "led", label: "Laps led", says: "led the most laps", of: (r) => r.led, from: (r) => r.led > 0, fmt: (v) => String(v), side: (r) => `in ${r.races} races`, note: "Laps finished in first place." },
];

export function CraftView({ data, index, seasons = null, now = new Date() }: { /** who each driver finished a season with, for stand-ins who raced for two teams */ seasons?: Record<string, SeasonRaces> | null; data: Record<string, Record<string, Row>>; index: SiteIndex; now?: Date }) {
  const years = Object.keys(data).sort().reverse();
  const [year, setYear] = useState(years[0]);
  const [k, setK] = useState("start");
  const [all, setAll] = useState(false);
  const mine = useMine();
  const m = METRICS.find((x) => x.k === k)!;
  const team = useMemo(() => { const t: Record<string, { team: string; color: string }> = {}; for (const [n, x] of Object.entries(index.teams[year] ?? {})) for (const d of x.drivers) t[d] = { team: n, color: x.color }; for (const [d, x] of Object.entries(seasons?.[year]?.drivers ?? {})) if (x.team) t[d] = { team: x.team, color: x.color }; return t; }, [index, year, seasons]);
  const rows = useMemo(() => {
    const most = Math.max(...Object.values(data[year]).map((r) => r.races));
    return Object.entries(data[year]).filter(([, r]) => half(r, most) && m.from(r)).map(([d, r]) => ({ d, r, v: m.of(r) })).sort((a, b) => b.v - a.v || a.d.localeCompare(b.d));
  }, [data, year, m]);
  const name = (d: string) => displayName(d, data[year][d]?.name);
  const race = (slug: string) => index.races.find((r) => r.slug === slug);
  const best = Object.entries(data[year]).filter(([, r]) => r.best).map(([d, r]) => ({ d, slug: r.best![0], from: r.best![1], to: r.best![2] }))
    .filter((b) => { const e = race(b.slug); return e && (now.getTime() - Date.parse(e.date) > GATE_DAYS * 864e5 || readWatched(b.slug)); })
    .sort((a, b) => b.from - b.to - (a.from - a.to) || a.to - b.to).slice(0, 5);
  const max = Math.max(...rows.map((r) => Math.abs(r.v)), 0.01);
  const two = rows.some((r) => r.v < 0);
  const shown = all ? rows : rows.slice(0, 10).concat(mine ? rows.slice(10).filter((r) => r.d === mine.driver) : []);
  if (!rows.length) return null;
  return (
    <section className="cf" aria-labelledby="cf-h">
      <div className="rv-head"><h2 id="cf-h">On track</h2><p>What each driver did with the car they had, counted from every lap.</p></div>
      <div className="dr-controls">
        <div className="dr-seg" role="group" aria-label="What to count">{METRICS.map((x) => <button key={x.k} aria-pressed={x.k === k} className={x.k === k ? "on" : ""} onClick={() => setK(x.k)}>{x.label}</button>)}</div>
        <label className="dr-year"><select aria-label="On track season" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
      </div>
      <div className="dr-cols">
        <div className="panel cf-panel">
          <p className="cf-say"><b>{name(rows[0].d)}</b> {m.says}{m.k === "led" ? " in" : ", on average, in"} {year}.</p>
          <ol className={`cf-list${two ? " signed" : ""}`}>
            {shown.map((r) => (
              <li key={r.d} className={mineKind(mine, r.d, team[r.d]?.team) === "driver" ? "is-mine" : undefined}>
                <span className="p">{rows.indexOf(r) + 1}</span>
                <span className="n"><b>{name(r.d)}</b><small>{shortTeam(team[r.d]?.team ?? "")}</small></span>
                <span className="b" aria-hidden="true"><i className={r.v < 0 ? "neg" : ""} style={{ ["--w" as string]: `${(100 * Math.abs(r.v)) / max}%`, background: team[r.d]?.color ?? "#888" }} /></span>
                <span className="v"><b>{m.fmt(r.v)}</b><small>{m.side(r.r)}</small></span>
              </li>
            ))}
          </ol>
          {rows.length > 10 && <button className="cf-more" onClick={() => setAll(!all)}>{all ? "Show the top 10" : `Show all ${rows.length}`}</button>}
          <p className="cz-foot">{m.note}</p>
        </div>
        {best.length > 0 && (
          <aside className="panel cf-best">
            <h2>Comeback drives, {year}</h2>
            <ol>{best.map((b) => <li key={b.d}><a href={`#/scorecard/${b.slug}`}><span><b>{name(b.d)}</b><small>{race(b.slug)!.race.replace(" Grand Prix", "")}</small></span><em>P{b.from}<i aria-label="to">→</i>P{b.to}</em></a></li>)}</ol>
            <p>Each driver's biggest climb of the season. Opens that race.</p>
          </aside>
        )}
      </div>
    </section>
  );
}

export function Craft({ index }: { index: SiteIndex }) {
  const [data, setData] = useState<Record<string, Record<string, Row>> | null>(null);
  const [seasons, setSeasons] = useState<Record<string, SeasonRaces> | null>(null);
  useEffect(() => { loadCraft().then(setData, () => setData(null)); loadSeasons().then(setSeasons, () => setSeasons(null)); }, []);
  return data && Object.keys(data).length ? <CraftView data={data} index={index} seasons={seasons} /> : null;
}
