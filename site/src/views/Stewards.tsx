import { useEffect, useMemo, useState } from "react";
import { loadStewards, type SiteIndex, type StewardsFile, type StewardsRace } from "../data";
import { Skeleton } from "../components/Skeleton";
import { displayName } from "../model/podium";
import { placeName } from "../names";
import { punished, rates, rowsOf, verdict, type Row } from "../season/stewards";
import { mayBeUnseen, raceOf } from "../weekend/state";
import "./stewards.css";

const listed = (cars: string[], name: (c: string) => string) => (cars.length > 4 ? `${cars.slice(0, 3).map(name).join(", ")} and ${cars.length - 3} more` : cars.length > 1 ? `${cars.slice(0, -1).map(name).join(", ")} and ${name(cars[cars.length - 1])}` : name(cars[0]));
const spot = (r: Row) => [r.lap ? `Lap ${r.lap}` : null, r.turn ? `Turn ${r.turn}` : null].filter(Boolean).join(", ");

function IncidentRow({ r, name, place, link }: { r: Row; name: (c: string) => string; place?: string; link?: boolean }) {
  const body = (
    <>
      <span className="sw-what"><b>{r.what ?? "Incident"}</b><small>{listed(r.cars, name)}</small></span>
      <span className="sw-where">{place && <b>{place}</b>}<small>{spot(r)}</small></span>
      <span className={`sw-out ${r.out}`}>{verdict(r)}</span>
    </>
  );
  return <li>{link ? <a href={`#/scorecard/${r.slug}`}>{body}</a> : <div>{body}</div>}</li>;
}

const PAGE = 12;

export function StewardsView({ data: file, index, now = new Date() }: { data: StewardsFile; index: SiteIndex; now?: Date }) {
  const data = file.races, name = (c: string) => displayName(c, file.names[c]);
  const years = [...new Set(Object.keys(data).map((s) => s.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState("all");
  const [what, setWhat] = useState("");
  const [who, setWho] = useState("");
  const [n, setN] = useState(PAGE);
  const race = useMemo(() => new Map(index.races.map((r) => [r.slug, r])), [index]);
  // a race you may not have seen yet stays out of the counts and the list
  const slugs = useMemo(() => Object.keys(data).filter((s) => (year === "all" || s.startsWith(year)) && !mayBeUnseen(index, s, now)).sort().reverse(), [data, year, index]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => slugs.flatMap((s) => rowsOf(s, data[s]).reverse()), [slugs, data]);
  const table = rates(rows), top = punished(rows).slice(0, 8);
  const corners = useMemo(() => {
    const by = new Map<string, { place: string; turn: number; laps: number }>();
    for (const s of slugs) for (const [turn, laps] of data[s].deleted) {
      const loc = race.get(s)?.location;
      if (!loc) continue;
      const x = by.get(`${loc}${turn}`) ?? { place: placeName(loc), turn, laps: 0 };
      x.laps += laps;
      by.set(`${loc}${turn}`, x);
    }
    return [...by.values()].sort((a, b) => b.laps - a.laps).slice(0, 5);
  }, [slugs, data, race]);
  const drivers = [...new Set(rows.flatMap((r) => r.cars))].sort((a, b) => name(a).localeCompare(name(b)));
  const list = rows.filter((r) => (!what || r.what === what) && (!who || r.cars.includes(who)));
  const undecided = rows.filter((r) => r.out === "open" || r.out === "later").length;
  const crash = table.find((t) => t.what === "Causing a collision");
  const reset = () => setN(PAGE);
  return (
    <section className="sw">
      <a className="db-back" href="#/drivers">Drivers</a>
      <h1 className="ev">Stewards' record <span>Every incident they named in a Grand Prix since {years[years.length - 1]}, and what came of it</span></h1>
      <div className="dr-seg" role="group" aria-label="Season">
        {["all", ...years].map((y) => <button key={y} aria-pressed={y === year} className={y === year ? "on" : ""} onClick={() => { setYear(y); setWhat(""); setWho(""); reset(); }}>{y === "all" ? "All" : y}</button>)}
      </div>
      <div className="sw-cols">
        <section className="panel sw-rates" aria-labelledby="sw-r">
          <h2 id="sw-r">How often it ends in a penalty</h2>
          {crash && <p className="sw-say">{crash.pen} of {crash.decided} collisions they ruled on were punished.</p>}
          <ul>
            {table.map((t) => (
              <li key={t.what}>
                <button aria-pressed={what === t.what} className={what === t.what ? "on" : ""} onClick={() => { setWhat(what === t.what ? "" : t.what); reset(); }}>
                  <span className="l">{t.what}</span>
                  <span className="b" aria-hidden="true"><i style={{ width: `${(100 * t.pen) / t.decided}%` }} /></span>
                  <span className="v"><b>{Math.round((100 * t.pen) / t.decided)}%</b><small>{t.pen} of {t.decided}</small></span>
                </button>
              </li>
            ))}
          </ul>
          <p className="sw-fine">Counted from {rows.length} incidents in {slugs.length} races. {undecided} have no decision in the timing feed, mostly because it came after the race, so they are left out of the percentages. No two incidents are quite alike: read these as habits, not rules.</p>
        </section>
        <div className="sw-side">
          <section className="panel" aria-labelledby="sw-d">
            <h2 id="sw-d">Most penalties</h2>
            <ol>{top.map((t) => <li key={t.d}><button aria-pressed={who === t.d} className={who === t.d ? "on" : ""} onClick={() => { setWho(who === t.d ? "" : t.d); reset(); }}><span>{name(t.d)}</span><b>{t.n}</b></button></li>)}</ol>
          </section>
          {corners.length > 0 && (
            <section className="panel" aria-labelledby="sw-c">
              <h2 id="sw-c">Corners that delete the most laps</h2>
              <ol>{corners.map((c) => <li key={c.place + c.turn}><div><span>{c.place}, Turn {c.turn}</span><b>{c.laps}</b></div></li>)}</ol>
            </section>
          )}
        </div>
      </div>
      <section className="panel sw-list" aria-labelledby="sw-l">
        <header>
          <h2 id="sw-l">Look up an incident</h2>
          <span className="dr-year"><select aria-label="Offence" value={what} onChange={(e) => { setWhat(e.target.value); reset(); }}><option value="">Any offence</option>{[...new Set(rows.flatMap((r) => r.what ?? []))].sort().map((w) => <option key={w}>{w}</option>)}</select></span>
          <span className="dr-year"><select aria-label="Driver" value={who} onChange={(e) => { setWho(e.target.value); reset(); }}><option value="">Any driver</option>{drivers.map((d) => <option key={d} value={d}>{name(d)}</option>)}</select></span>
          <span className="sw-n" aria-live="polite">{list.length} incident{list.length === 1 ? "" : "s"}</span>
        </header>
        <ul className="sw-rows">{list.slice(0, n).map((r, i) => <IncidentRow key={`${r.slug}-${i}`} r={r} name={name} place={`${raceOf(index, r.slug)?.name.replace("Grand Prix", "GP") ?? "Round " + Number(r.slug.slice(5))} ${r.slug.slice(0, 4)}`} link={race.has(r.slug)} />)}</ul>
        {!list.length && <p className="sw-fine">Nothing matches both of those.</p>}
        {list.length > n && <button className="cf-more" onClick={() => setN(n + 24)}>Show more</button>}
      </section>
    </section>
  );
}

export function Stewards({ index, now }: { index: SiteIndex; now?: Date }) {
  const [data, setData] = useState<StewardsFile | null | undefined>(undefined);
  useEffect(() => { loadStewards().then(setData, () => setData(null)); window.scrollTo?.(0, 0); }, []);
  if (data === undefined) return <Skeleton />;
  if (!data || !Object.keys(data.races).length) return <section className="sw"><a className="db-back" href="#/drivers">Drivers</a><h1 className="ev">Stewards' record</h1><p className="sub">The record appears after the next site update.</p></section>;
  return <StewardsView data={data} index={index} now={now} />;
}

/** one race's incidents, on its debrief */
export function RaceStewards({ slug, who }: { slug: string; who: { name: (c: string) => string } }) {
  const [race, setRace] = useState<StewardsRace | null>(null);
  useEffect(() => { let on = true; loadStewards().then((d) => on && setRace(d.races[slug] ?? null), () => {}); return () => { on = false; }; }, [slug]);
  return race?.rows.length ? <RaceStewardsView slug={slug} race={race} name={who.name} /> : null;
}

export function RaceStewardsView({ slug, race, name }: { slug: string; race: StewardsRace; name: (c: string) => string }) {
  const [all, setAll] = useState(false);
  const rows = rowsOf(slug, race);
  const pens = rows.reduce((n, r) => n + Object.keys(r.pen).length, 0);
  // penalties first when the list is cut short, then in race order
  const keep = new Set([...rows].sort((a, b) => Number(b.out === "penalty") - Number(a.out === "penalty")).slice(0, 6));
  const del = race.deleted.reduce((n, [, l]) => n + l, 0);
  return (
    <section className="panel db-sec sw-race" aria-labelledby="sw-race-h">
      <header className="db-h"><h2 id="sw-race-h">The stewards</h2></header>
      <p className="db-lede">{rows.length} incident{rows.length === 1 ? "" : "s"} looked at, {pens ? `${pens} ${pens === 1 ? "penalty" : "penalties"} given` : "no penalties given"} during the race{del ? `. ${del} lap${del === 1 ? "" : "s"} deleted for track limits` : ""}.</p>
      <ul className="sw-rows">{rows.filter((r) => all || keep.has(r)).map((r, i) => <IncidentRow key={i} r={r} name={name} />)}</ul>
      {rows.length > 6 && <button className="cf-more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
      <p className="db-fine">From race control's messages. <a href="#/drivers/stewards">How these usually go</a></p>
    </section>
  );
}
