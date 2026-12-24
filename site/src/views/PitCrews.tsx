import { useEffect, useState } from "react";
import { loadPits, type PitSeason, type PitsFile, type SiteIndex } from "../data";
import { Skeleton } from "../components/Skeleton";
import { displayName } from "../model/podium";
import { shortTeam } from "../names";
import { mayBeUnseen, raceOf } from "../weekend/state";
import "./craft.css";
import "./stewards.css";

export function PitCrewsView({ data: file, index, now = new Date() }: { data: PitsFile; index: SiteIndex; now?: Date }) {
  const data = file.seasons;
  const years = Object.keys(data).sort().reverse();
  const [year, setYear] = useState(years[0]);
  const s = data[year];
  // our own team names and colours, found through the drivers; a mid-season swap leaves a driver in two teams, so the best match wins
  const shared = (t: { drivers: string[] }, drivers: string[]) => t.drivers.filter((d) => drivers.includes(d)).length;
  const team = (drivers: string[]) => Object.entries(index.teams[year] ?? {}).filter(([, t]) => shared(t, drivers)).sort((a, b) => shared(b[1], drivers) - shared(a[1], drivers))[0];
  const lo = Math.floor(Math.min(...s.teams.map((t) => t.lo)) * 2) / 2, hi = Math.ceil(Math.max(...s.teams.map((t) => t.hi)) * 2) / 2;
  const x = (v: number) => `${(100 * (v - lo)) / (hi - lo)}%`;
  const name = (t: PitSeason["teams"][number]) => shortTeam(team(t.drivers)?.[0] ?? t.team);
  const [first] = s.teams;
  const level = s.teams.filter((t) => t.mid - first.mid < 0.1).map(name);
  const race = (slug: string) => raceOf(index, slug);
  const best = s.best.filter((b) => !mayBeUnseen(index, b[3], now)).slice(0, 5);
  return (
    <section className="drivers sw">
      <a className="db-back" href="#/drivers">Drivers</a>
      <h1 className="ev">Pit crews <span>How long each car really stands still</span></h1>
      {years.length > 1 && <div className="dr-seg" role="group" aria-label="Season">{years.map((y) => <button key={y} aria-pressed={y === year} className={y === year ? "on" : ""} onClick={() => setYear(y)}>{y}</button>)}</div>}
      <div className="dr-cols pc-best">
        <div className="panel cf-panel">
          <p className="cf-say"><b>{level.length > 1 ? `${level.slice(0, -1).join(", ")} and ${level[level.length - 1]}` : level[0]}</b> had the quickest usual stop in {year}: {first.mid.toFixed(1)} seconds.</p>
          <div className="pc-head" aria-hidden="true"><span>Quicker</span><span>Slower</span></div>
          <ol className="pc-list">
            {s.teams.map((t, i) => (
              <li key={t.team} style={{ ["--tc" as string]: team(t.drivers)?.[1].color ?? "#8e8e93" }}>
                <span className="p">{i + 1}</span><span className="n">{name(t)}</span>
                <span className="pc-bar" aria-hidden="true"><i style={{ left: x(t.lo), width: `calc(${x(t.hi)} - ${x(t.lo)})` }} /><b style={{ left: x(t.mid) }} /></span>
                <span className="v" title={`Half of their stops took ${t.lo.toFixed(1)} to ${t.hi.toFixed(1)} s`}>{t.mid.toFixed(1)} s</span>
                <span className="s">{t.slow} of {t.n} over 4 s</span>
              </li>
            ))}
          </ol>
          <p className="cz-foot">The white mark is the middle stop, the bar where half of their stops fell. Stops are timed to a tenth, so crews a tenth apart are level. Penalties served, long repairs and damage from the first two laps are left out. Timing is missing for some stops{s.timed < s.races ? `, and for ${s.races - s.timed} of ${s.races} races entirely` : ""}.</p>
        </div>
        {best.length > 0 && (
          <aside className="panel cf-best">
            <h2>Quickest stops, {year}</h2>
            <ol>{best.map((b) => <li key={b[3] + b[1] + b[4]}><a href={race(b[3])?.exported ? `#/scorecard/${b[3]}` : undefined}><span><b>{displayName(b[1], file.names[b[1]])}</b><small>{race(b[3])?.name.replace("Grand Prix", "GP") ?? b[3]}, lap {b[4]}</small></span><em>{b[0].toFixed(1)} s</em></a></li>)}</ol>
          </aside>
        )}
      </div>
    </section>
  );
}

export function PitCrews({ index, now }: { index: SiteIndex; now?: Date }) {
  const [data, setData] = useState<PitsFile | null | undefined>(undefined);
  useEffect(() => { loadPits().then(setData, () => setData(null)); window.scrollTo?.(0, 0); }, []);
  if (data === undefined) return <Skeleton />;
  if (!data || !Object.keys(data.seasons).length) return <section className="sw"><a className="db-back" href="#/drivers">Drivers</a><h1 className="ev">Pit crews</h1><p className="sub">Pit stop times appear after the next site update.</p></section>;
  return <PitCrewsView data={data} index={index} now={now} />;
}
