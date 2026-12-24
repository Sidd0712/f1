import { useEffect, useMemo, useState } from "react";
import { loadSeasons } from "../data";
import { Lines } from "../components/Lines";
import { SYSTEMS, score, settledAt, systemsFor, type SeasonRaces } from "../season/scoring";
import { useMine } from "../mine";
import { shortTeam } from "../names";
import { displayName } from "../model/podium";
import "./story.css";

const pts = (n: number) => { const r = Math.round(n * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
const round = (max: number) => { const s = [1, 2, 5, 10, 20, 25, 50, 100, 200].find((v) => max / v <= 5) ?? 200; return Array.from({ length: Math.floor(max / s) + 1 }, (_, i) => i * s); };

/** the season's points race, and what another era's scoring would have made of it */
export function PointsRaceView({ seasons, start, ended, planned }: { seasons: Record<string, SeasonRaces>; start?: number; /** a season that is over, even if our data stops short of its last race */ ended?: number; planned?: (year: number) => number }) {
  const years = Object.keys(seasons).sort().reverse();
  const [year, setYear] = useState(start && seasons[start] ? String(start) : years[0]);
  const [sysId, setSys] = useState("real");
  const mine = useMine();
  // the names people use, not the ones on the entry list
  const s = useMemo<SeasonRaces>(() => ({ ...seasons[year], drivers: Object.fromEntries(Object.entries(seasons[year].drivers).map(([c, d]) => [c, { ...d, name: displayName(c, d.name) }])) }), [seasons, year]);
  const systems = systemsFor(s);
  const sys = systems.find((x) => x.id === sysId) ?? SYSTEMS[0];
  const real = useMemo(() => score(s, SYSTEMS[0]), [s]);
  const rows = useMemo(() => score(s, sys), [s, sys]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const on = picked ?? new Set([...rows.slice(0, 4).map((r) => r.code), ...(mine && s.drivers[mine.driver] ? [mine.driver] : [])]);
  const shown = rows.filter((r, i) => i < 10 || on.has(r.code));
  const max = Math.max(rows[0].total, 1);
  const [a, b] = rows;
  const settled = settledAt(rows, sys);
  const total = planned?.(Number(year)) ?? 0, short = total - s.races.length;
  const over = short <= 0, cut = !over && Number(year) === ended;
  const flipped = a.code !== real[0].code;
  const unit = sys.id === "wins" ? (n: number) => `win${n === 1 ? "" : "s"}` : (n: number) => `point${n === 1 ? "" : "s"}`;
  // points handed back are an average, so whole numbers are as fine as they go
  const show = (n: number) => pts(sys.back ? Math.round(n) : n);
  const back = (c: string) => Math.round((s.drivers[c].back ?? []).reduce((x, y) => x + y, 0));
  const gap = sys.back ? Math.round(a.total - b.total) : Math.round(10 * (a.total - b.total)) / 10;
  const verdict = flipped
    ? `${sys.back ? "With no retirements" : `On ${sys.short}`}, ${a.name} finishes ahead of ${real[0].name}.`
    : `${a.name} ${over ? "comes out on top" : cut ? `led with ${short} to go` : "leads"}${sys.id === "real" ? "" : sys.back ? " without retirements too" : ` on ${sys.short} too`}.`;
  const detail = `${gap ? `${pts(gap)} ${unit(gap)} clear of ${b.name}` : a.total > b.total ? `Less than a point clear of ${b.name}` : `Level with ${b.name}, ahead on better finishes`}${!over ? ` after ${s.races.length}${cut ? ` of ${total}` : ""} races` : settled ? `, out of reach after ${s.races[settled - 1][1]}` : ", and it went to the last race"}.${cut ? ` We don't have the last ${short === 1 ? "one" : short} yet.` : ""}`;
  const change = (year2: string) => { setYear(year2); setPicked(null); };
  return (
    <div className="pr">
      <div className="pr-ctl">
        <div className="dr-seg" role="group" aria-label="Points system">
          {systems.map((x) => <button key={x.id} aria-pressed={x.id === sys.id} className={x.id === sys.id ? "on" : ""} onClick={() => { setSys(x.id); setPicked(null); }}>{x.label}</button>)}
        </div>
        <label className="dr-year"><select aria-label="Season" value={year} onChange={(e) => change(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
      </div>
      <div className="panel pr-card">
        <div className="pr-say" aria-live="polite"><h3 className={flipped ? "flip" : undefined}>{verdict}</h3><p>{detail}</p></div>
        <div className="pr-cols">
          <Lines
            lines={shown.map((r) => ({ code: r.code, name: r.name, color: r.color, vals: [0, ...r.cum], dash: r.dash }))} on={on}
            onToggle={(c) => { const n = new Set(on); if (!n.delete(c)) n.add(c); setPicked(n); }}
            min={0} max={max} ticks={round(max)} fmt={show} step={(i) => (i ? `After ${s.races[i - 1][1]}` : "Before round 1")}
            xTick={(i) => (i && (i === 1 || i % 5 === 0) ? `R${i}` : null)} height={(w) => (w < 560 ? 300 : 380)}
            label={`Points race ${year}, ${sys.label}: ${rows.slice(0, 5).map((r) => `${r.name} ${show(r.total)}`).join(", ")}. Use the arrow keys to read it race by race.`}
          />
          <ol className="pr-table" aria-label={`Final order, ${sys.label}`}>
            {rows.slice(0, 10).map((r, i) => {
              const was = real.findIndex((x) => x.code === r.code), d = was - i;
              return (
                <li key={r.code}>
                  <span className="p">{i + 1}</span><i style={{ background: r.color }} /><span className="n"><b>{last(r.name)}</b><small>{shortTeam(r.team)}</small></span>
                  {sys.back && <span className="bk" title="Points handed back">{back(r.code) ? `+${back(r.code)}` : ""}</span>}
                  {sys.id !== "real" && <span className={`d ${d > 0 ? "up" : d < 0 ? "dn" : ""}`} aria-label={d ? `${Math.abs(d)} ${d > 0 ? "up" : "down"} on the real order` : "same place"}>{d ? `${d > 0 ? "↑" : "↓"}${Math.abs(d)}` : ""}</span>}
                  <b className="t">{show(r.total)}</b>
                </li>
              );
            })}
          </ol>
        </div>
        <p className="pr-note">{sys.note} Grands Prix only: sprint points are left out, so totals differ from the official table. Dashed lines are the second car of a team. Tap a name to light it up.</p>
      </div>
    </div>
  );
}

export function PointsRace({ start, ended, planned }: { start?: number; ended?: number; planned?: (year: number) => number }) {
  const [data, setData] = useState<Record<string, SeasonRaces> | null>(null);
  useEffect(() => { loadSeasons().then(setData, () => setData(null)); }, []);
  if (!data || !Object.keys(data).length) return null;
  return (
    <section className="band" aria-labelledby="pr-h">
      <div className="wrapx">
        <div className="sh"><div><h2 id="pr-h">The points race</h2><p>How the season was won, race by race. Then change the scoring and see if it still would have been.</p></div></div>
        <PointsRaceView seasons={data} start={start} ended={ended} planned={planned} />
      </div>
    </section>
  );
}
