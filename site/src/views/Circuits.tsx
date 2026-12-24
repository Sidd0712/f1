import { useEffect, useState } from "react";
import { loadCircuits, type CalendarEntry, type CircuitGuide, type SiteIndex } from "../data";
import { Backdrop, Hero } from "../components/Hero";
import { formatDay } from "../components/Shell";
import { Skeleton } from "../components/Skeleton";
import { TrackOutline } from "./SeasonBrowser";
import { CircuitStrategy, findProfile } from "./Lab";
import { PoleLapBand } from "./PoleLap";
import { Traffic } from "./Traffic";
import { fullCalendar, raceEnd } from "../season/calendar";
import { placeName } from "../names";
import { racesWord, type Profile } from "../strategy";
import { readWatched, GATE_DAYS } from "../weekend/state";
import "./weekend.css";
import "./circuits.css";

export type Circuit = { id: string; circuit: string; place: string; guide?: CircuitGuide; next?: CalendarEntry };

/** every circuit we have laps for, the ones on the calendar first and in race order */
export function circuitList(index: SiteIndex, guides: Record<string, CircuitGuide> | null, now: Date): Circuit[] {
  const cal = fullCalendar(index.calendar).filter((c) => (raceEnd(c) ?? 0) > now.getTime()).sort((a, b) => a.year - b.year || a.round - b.round);
  const by = new Map<string, Circuit>();
  for (const r of index.races) if (r.hasLaps) by.set(r.location, { id: r.location, circuit: r.circuit, place: placeName(r.location), guide: guides?.[r.circuit], next: cal.find((c) => c.circuitId === r.location || c.circuit === r.circuit) });
  return [...by.values()].sort((a, b) => (a.next ? Date.parse(a.next.sessions.race!) : Infinity) - (b.next ? Date.parse(b.next.sessions.race!) : Infinity) || a.place.localeCompare(b.place));
}

const poleWins = (g: CircuitGuide) => g.races.filter((r) => r.grid === 1).length;
const short = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const SORTS = [
  { k: "cal", label: "Next up" },
  { k: "passes", label: "Most passing" },
  { k: "pole", label: "Pole matters most" },
] as const;
/** fewer races than this and a circuit can't be ranked */
const ENOUGH = 3;

function CircuitIndex({ list }: { list: Circuit[] }) {
  const [sort, setSort] = useState<(typeof SORTS)[number]["k"]>("cal");
  const ranked = sort === "cal" ? list : list.filter((c) => c.guide && c.guide.races.length >= ENOUGH)
    .sort((a, b) => (sort === "passes" ? b.guide!.passes - a.guide!.passes : poleWins(b.guide!) / b.guide!.races.length - poleWins(a.guide!) / a.guide!.races.length || b.guide!.races.length - a.guide!.races.length));
  const top = Math.max(...list.map((c) => c.guide?.passes ?? 0), 1);
  const has = list.some((c) => c.guide);
  const groups: [string | null, Circuit[]][] = sort === "cal" && ranked.some((c) => c.next) ? [[null, ranked.filter((c) => c.next)], ["Not on the calendar", ranked.filter((c) => !c.next)]] : [[null, ranked]];
  return (
    <section className="cz">
      <h1 className="ev">Circuits <span>What kind of race each track gives you, from every lap since 2018</span></h1>
      {has && <div className="chips" role="group" aria-label="Order">{SORTS.map((s) => <button key={s.k} aria-pressed={sort === s.k} className={sort === s.k ? "on" : ""} onClick={() => setSort(s.k)}>{s.label}</button>)}</div>}
      {groups.map(([h, cs]) => cs.length > 0 && (
        <div key={h ?? "main"}>
          {h && <h2 className="cz-h">{h}</h2>}
          <ul className="cz-grid">
            {cs.map((c) => (
              <li key={c.id}>
                <a className="cz-card" href={`#/circuits/${c.id}`}>
                  <TrackOutline circuit={c.circuit} className="outline" />
                  <b>{c.place}</b>
                  <span className="cz-sub">{c.next ? `Round ${c.next.round} · ${short(c.next.sessions.race!)}` : racesWord(c.guide?.races.length ?? 0) + " in our data"}</span>
                  {c.guide && (
                    <span className="cz-facts">
                      <span><small>Passes a race</small><b>{Math.round(c.guide.passes)}</b><i aria-hidden="true"><em style={{ width: `${(100 * c.guide.passes) / top}%` }} /></i></span>
                      <span><small>Pole wins</small><b>{poleWins(c.guide)} of {c.guide.races.length}</b><i aria-hidden="true"><em style={{ width: `${(100 * poleWins(c.guide)) / c.guide.races.length}%` }} /></i></span>
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {sort !== "cal" && <p className="cz-note">Circuits with fewer than {ENOUGH} races are left out of this order.</p>}
    </section>
  );
}

/** one line on what the numbers add up to; careful with small samples */
export function character(g: CircuitGuide, rank: number, of: number): string {
  if (g.races.length < ENOUGH) return `Only ${racesWord(g.races.length)} here so far, so take all of this as a first impression.`;
  const pole = poleWins(g) / g.races.length;
  const third = rank <= of / 3 ? "hi" : rank > (2 * of) / 3 ? "lo" : "mid";
  if (third === "lo" && pole >= 0.6) return "Hard to pass and usually won from pole, so Saturday decides most of it.";
  if (third === "lo") return "Hard to pass, but pole doesn't always hold on, so strategy and safety cars get a say.";
  if (third === "hi" && pole >= 0.6) return "Plenty of passing behind, yet the car on pole usually gets away with it.";
  if (third === "hi") return "Cars can pass here, and the winner often comes from behind the front row's best slot.";
  return pole >= 0.6 ? "An average amount of passing, and pole is a big advantage." : "An average amount of passing, and pole is no guarantee.";
}

const pc = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

function Slots({ g }: { g: CircuitGuide }) {
  const rows = g.slots.map(([n, pod, pts, med], i) => ({ slot: i + 1, n, pod, pts, med })).filter((r) => r.n > 0);
  return (
    <div className="panel cz-panel">
      <div className="ph"><h2>What a grid slot is worth</h2><span className="meta">{racesWord(g.races.length)}</span></div>
      <div className="cz-slots" role="table" aria-label="Podium and points chances by grid slot">
        <div role="row" className="head"><span role="columnheader">Grid</span><span role="columnheader" className="cz-leg"><span><i className="pod" />Podium</span><span><i className="pts" />Points</span></span><span role="columnheader">Usual finish</span></div>
        {rows.map((r) => (
          <div role="row" key={r.slot} title={`P${r.slot}: ${r.pod} podiums and ${r.pts} points finishes from ${r.n} starts`}>
            <span role="cell">P{r.slot}</span>
            <span role="cell" className="bar" aria-label={`${pc(r.pod, r.n)}% podium, ${pc(r.pts, r.n)}% points`}><i className="pts" style={{ width: `${pc(r.pts, r.n)}%` }} /><i className="pod" style={{ width: `${pc(r.pod, r.n)}%` }} /></span>
            <span role="cell">{r.med != null ? `P${Math.round(r.med)}` : "–"}</span>
          </div>
        ))}
      </div>
      <p className="cz-foot">Bars are how often that slot reached the podium or the points, retirements included. Usual finish is the middle result of the cars that made it to the flag.</p>
    </div>
  );
}

function Winners({ c, index, now }: { c: Circuit; index: SiteIndex; now: Date }) {
  const colors = (year: number) => { const m: Record<string, string> = {}; for (const t of Object.values(index.teams[String(year)] ?? {})) for (const d of t.drivers) m[d] = t.color; return m; };
  return (
    <div className="panel cz-panel">
      <div className="ph"><h2>Every race here</h2><span className="meta">Opens the race's debrief</span></div>
      <ol className="cz-won">
        {c.guide!.races.map((r) => {
          const e = index.races.find((x) => x.slug === r.slug);
          if (!e) return null;
          const hidden = now.getTime() - Date.parse(e.date) < GATE_DAYS * 864e5 && !readWatched(r.slug);
          return (
            <li key={r.slug}><a href={`#/scorecard/${r.slug}`}>
              <span className="y">{e.year}</span>
              {hidden ? <span className="w">Result hidden until you've watched it</span> : (
                <><span className="w"><i style={{ background: colors(e.year)[r.winner ?? ""] ?? "#888" }} /><b>{r.winner ?? "–"}</b> from {r.grid ? `P${r.grid}` : "the pit lane"}</span><span className="x">{r.passes} passes{r.sc ? " · safety car" : ""}</span></>
              )}
            </a></li>
          );
        })}
      </ol>
    </div>
  );
}

function CircuitPage({ c, list, index, strat, now }: { c: Circuit; list: Circuit[]; index: SiteIndex; strat: Record<string, Profile> | null; now: Date }) {
  const g = c.guide;
  const ranked = list.filter((x) => x.guide && x.guide.races.length >= ENOUGH).sort((a, b) => b.guide!.passes - a.guide!.passes);
  const rank = ranked.findIndex((x) => x.id === c.id) + 1;
  const sc = g?.races.filter((r) => r.sc).length ?? 0;
  const prof = strat ? findProfile(strat, { circuit: c.circuit, location: c.id }, {}) : undefined;
  const at = list.findIndex((x) => x.id === c.id);
  const near = [list[at - 1], list[at + 1]];
  return (
    <section className="wk cz-page">
      <Hero
        track={false}
        circuit={c.circuit}
        title={c.place}
        subtitle={c.next ? `${c.circuit} · next race ${formatDay(c.next.sessions.race!.slice(0, 10))}` : c.circuit}
        aside={<div className="cz-map"><TrackOutline circuit={c.circuit} className="outline" /></div>}
        dock={g ? [
          <div className="glass dc" key="p"><div className="k"><span>On-track passes</span>{rank > 0 && <span>{rank === 1 ? "Most" : `${rank} of ${ranked.length}`}</span>}</div><span className="big">{Math.round(g.passes)}<small>in a usual race</small></span><p>{character(g, rank, ranked.length)}</p></div>,
          <div className="glass dc" key="w"><div className="k"><span>Won from pole</span></div><span className="big">{poleWins(g)}<small>of {racesWord(g.races.length)}</small></span><p>{(() => { const far = Math.max(...g.races.map((r) => r.grid ?? 0)); return far > 1 ? `The furthest back a winner has started is P${far}.` : "Nobody has won from anywhere else."; })()}</p></div>,
          <div className="glass dc" key="s"><div className="k"><span>Safety car</span></div><span className="big">{sc}<small>of {racesWord(g.races.length)}</small></span><p>{sc / g.races.length >= 0.7 ? "Expect one. Teams keep a stop in hand for it." : sc / g.races.length <= 0.3 ? "Rare here, so plans usually run as drawn." : "About as likely as not."}</p></div>,
        ] : undefined}
      />
      {g && (
        <section className="band" aria-labelledby="cz-grid-h"><div className="wrapx">
          <div className="sh"><div><h2 id="cz-grid-h">From grid to flag</h2><p>Where the winners started, and what each slot has turned into.</p></div>
            {c.next && <a className="btn" href={`#/lab/grid/${c.next.year}-${c.next.round}`}>Build a grid here</a>}</div>
          <div className="two"><Slots g={g} /><Winners c={c} index={index} now={now} /></div>
          <Traffic id={c.id} />
        </div></section>
      )}
      <PoleLapBand id={c.id} place={c.place} index={index} />
      {prof && strat && (
        <section className="band" aria-labelledby="cz-strat-h"><div className="wrapx">
          <div className="sh"><div><h2 id="cz-strat-h">Strategy</h2><p>The plans top-10 finishers used. A guide to what usually works, not a prediction.</p></div></div>
          <CircuitStrategy key={c.id} circuit={prof} profile={strat[prof]} place={c.place} />
        </div></section>
      )}
      <nav className="wrapx cz-nav" aria-label="Other circuits">
        {near.map((x, i) => (x ? <a key={x.id} href={`#/circuits/${x.id}`} className={i ? "next" : ""}><small>{i ? "Next" : "Previous"}</small>{x.place}</a> : <span key={i} />))}
        <a className="all" href="#/circuits">All circuits</a>
      </nav>
    </section>
  );
}

export function Circuits({ index, strat, id, now = new Date() }: { index: SiteIndex; strat: Record<string, Profile> | null; id?: string; now?: Date }) {
  const [guides, setGuides] = useState<Record<string, CircuitGuide> | null | undefined>(undefined);
  useEffect(() => { loadCircuits().then(setGuides, () => setGuides(null)); }, []);
  useEffect(() => { window.scrollTo?.(0, 0); }, [id]);
  if (guides === undefined) return <Skeleton />;
  const list = circuitList(index, guides, now);
  const c = id ? list.find((x) => x.id === id) : undefined;
  if (c) return <CircuitPage key={c.id} c={c} list={list} index={index} strat={strat} now={now} />;
  return <>{id && <Backdrop circuit="" />}<CircuitIndex list={list} /></>;
}
