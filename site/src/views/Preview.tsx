import { useState } from "react";
import type { SiteIndex } from "../data";
import type { PodiumModel } from "../model/podium";
import type { Profile } from "../strategy";
import type { Pace } from "../season/pace";
import { Hero } from "../components/Hero";
import { Skeleton } from "../components/Skeleton";
import { buildBrief, type Brief, type Session } from "../preview/brief";
import { fullCalendar } from "../season/calendar";
import { forecaster } from "../season/pace";
import { seasonCalls } from "../season/forecast";
import { nextRace } from "../data";
import { markWatched, weekendState } from "../weekend/state";
import { titlePct, useChampionship } from "./TitleOdds";
import { driverColors } from "./Weekend";
import "./preview.css";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const GREY = "#888";

/** day and time in the reader's own time zone; day only until the export has the session times */
function when(s: Session) {
  const d = new Date(s.timed ? s.at : `${s.at}T12:00:00Z`);
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(s.timed ? {} : { timeZone: "UTC" }) });
  return { day, time: s.timed ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null };
}

function out(b: Brief) {
  if (b.days === 0) return "Race day";
  if (b.days <= 6) return "Race week";
  return `${b.days} days to go`;
}

export function Preview({ index, model, pace = null, strat = null, now = new Date(), slug }: { index: SiteIndex; model: PodiumModel | null; pace?: Pace | null; strat?: Record<string, Profile> | null; now?: Date; slug?: string }) {
  if (!model) return <Skeleton />;
  const b = buildBrief({ index, model, pace, strat, now, slug });
  if (!b) return <section><p className="sub wrapx">No race coming up in our data yet. The brief shows up here once the next calendar is out.</p></section>;
  const colors = driverColors(index);
  const isNext = nextRace(fullCalendar(index.calendar), now)?.round === b.race.round && nextRace(fullCalendar(index.calendar), now)?.year === b.race.year;
  const top = b.rows.slice(0, 6);
  const max = Math.max(...top.map((r) => r.win), 0.01);
  return (
    <section className="brief">
      <Hero circuit={b.race.circuit} title={b.place} subtitle={`${out(b)} · Round ${b.race.round} · ${b.race.race}`} />
      <article className="wrapx br">
        <p className="br-lede">{b.lede}</p>

        <dl className="br-times" aria-label="Sessions">
          {b.sessions.map((s) => {
            const w = when(s);
            return (
              <div key={s.name} className={s.name === "Race" ? "race" : ""}>
                <dt>{s.name}</dt>
                <dd>{w.day}<span>{w.time ?? "time to come"}</span></dd>
              </div>
            );
          })}
        </dl>

        <h2>The odds</h2>
        <ol className="br-odds" aria-label="Win and podium chances">
          <li className="head" aria-hidden="true"><span /><span>Win</span><span>Podium</span></li>
          {top.map((r) => (
            <li key={r.driver}>
              <span className="who">
                <i style={{ background: colors[r.driver]?.color ?? GREY }} />
                <span><b>{r.name}</b><small>{r.team} · {b.basis === "grid" ? "starts" : "projected"} P{r.grid}</small></span>
              </span>
              <span className="w"><b>{pct(r.win)}</b><span className="wbar" aria-hidden="true"><em style={{ width: `${(r.win / max) * 100}%` }} /></span></span>
              <span className="p">{pct(r.podium)}</span>
            </li>
          ))}
        </ol>
        <p className="br-foot">
          {b.basis === "grid" ? "From the real grid. " : "From a projected grid until qualifying sets the real one. "}
          {isNext ? <a href="#/weekend">Every driver, the grid and strategy</a> : <a href={`#/lab/grid/${b.race.year}-${b.race.round}`}>Build your own grid for this race</a>}
        </p>

        {b.watch.length > 0 && (
          <>
            <h2>Worth watching</h2>
            <ul className="br-watch">
              {b.watch.map((w) => (
                <li key={w.head}><b>{w.head}</b><p>{w.text}</p></li>
              ))}
            </ul>
          </>
        )}

        <Title index={index} model={model} pace={pace} now={now} year={b.race.year} colors={colors} />
      </article>
    </section>
  );
}

/** the title picture, hidden while the last race is still unwatched: the standings would give the result away */
function Title({ index, model, pace, now, year, colors }: { index: SiteIndex; model: PodiumModel; pace: Pace | null; now: Date; year: number; colors: Record<string, { color: string }> }) {
  const [, bump] = useState(0);
  const cal = fullCalendar(index.calendar);
  const st = weekendState(cal, index.races, index.weekendGrid, now);
  const started = index.races.some((r) => r.year === year && r.hasLaps);
  // mid-season without the standings the simulation would start from zero points: say nothing rather than mislead
  const usable = !started || index.standings?.year === year;
  const calls = usable ? seasonCalls(forecaster(model, pace), cal, year, index.weekendGrid, now) : [];
  const odds = useChampionship(calls, index.standings);
  if (!usable) return null;
  if (st.kind === "gate")
    return (
      <>
        <h2>Title</h2>
        <div className="br-gate">
          <p>Hidden until you've seen the {st.gated.race}, so the standings don't give it away.</p>
          <button className="ghost" onClick={() => { markWatched(st.gated.slug); bump((n) => n + 1); }}>I've seen it</button>
        </div>
      </>
    );
  const lead = odds?.drivers.filter((d) => d.alive).slice(0, 3) ?? [];
  return (
    <>
      <h2>Title</h2>
      {!odds ? (
        <p className="br-wait" aria-busy="true">Playing out the season…</p>
      ) : (
        <>
          <ul className="br-title">
            {lead.map((d) => (
              <li key={d.driver}>
                <i style={{ background: colors[d.driver]?.color ?? GREY }} />
                <b>{model.displayName(d.driver)}</b>
                <span>{odds.fromRound > 0 ? `${d.now} pts` : d.team}</span>
                <em>{titlePct(d.title, d.alive)}</em>
              </li>
            ))}
          </ul>
          <p className="br-foot">{odds.decided ? `${model.displayName(odds.decided)} can no longer be caught. ` : ""}<a href="#/season">The whole championship</a></p>
        </>
      )}
    </>
  );
}
