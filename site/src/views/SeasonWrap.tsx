import { shortTeam } from "../names";
import { useEffect, useState } from "react";
import { loadMeta, loadResult, type SiteIndex } from "../data";
import { summarize, type SeasonSummary } from "../weekend/season";
import { Hero } from "../components/Hero";
import { Skeleton } from "../components/Skeleton";
import { OFFSEASON_CIRCUIT } from "../weekend/state";
import { fullCalendar, TESTING } from "../season/calendar";
import { nextRace } from "../data";
import { Doors } from "../components/Doors";
import { displayName } from "../model/podium";
import { PointsRace } from "./PointsRace";
import "./season.css";

const short = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** home between seasons: how the last one was won, and how long until the next */
export function SeasonWrap({ index, now = new Date() }: { index: SiteIndex; now?: Date }) {
  const done = index.races.filter((r) => r.hasLaps);
  const year = Math.max(...done.map((r) => r.year));
  const races = done.filter((r) => r.year === year).sort((a, b) => a.round - b.round);
  const lastRace = races[races.length - 1];
  const planned = index.calendar.filter((c) => c.year === year).length;
  const [sum, setSum] = useState<SeasonSummary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all(races.map((r) => Promise.all([loadMeta(r.slug), loadResult(r.slug)]).then(([meta, result]) => ({ meta, result })).catch(() => null)))
      .then((xs) => { if (alive) setSum(summarize(xs.filter((x) => x != null))); }, () => alive && setFailed(true));
    return () => { alive = false; };
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  const leader = sum?.drivers[0];
  const max = Math.max(1, ...(sum?.drivers.slice(0, 8).map((d) => d.podiums) ?? [1]));
  const table = index.standings && index.standings.year === year ? index.standings : null;
  const champ = table?.drivers[0];
  const final = table ? table.round >= planned : false;
  // the standings and the race files name a few teams differently ("Red Bull" and "Red Bull Racing")
  const teamColor = (team: string) => Object.entries(index.teams[year] ?? {}).find(([name]) => shortTeam(name) === shortTeam(team))?.[1].color;
  // Jolpica lists a stand-in's other team last; the race files say who they finished the season with
  const seat = (d: { code: string; team: string }) => sum?.teams[d.code] || d.team;
  const pts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const pc = (a: number, b: number) => `${Math.round((100 * a) / Math.max(b, 1))}%`;

  const next = nextRace(fullCalendar(index.calendar), now);
  const start = next?.sessions.race;
  const days = start ? Math.max(0, Math.ceil((Date.parse(start) - now.getTime()) / 864e5)) : null;
  const test = next && TESTING[next.year] && Date.parse(TESTING[next.year].from) > now.getTime() ? TESTING[next.year] : null;
  const wait = planned - races.length;

  return (
    <section className="wrap wk home">
      <Hero
        circuit={OFFSEASON_CIRCUIT}
        title={champ ? displayName(champ.code, champ.name) : `The ${year} season`}
        subtitle={champ ? `${year} ${final ? "World Champion" : "championship leader"} · ${pts(champ.points)} points · ${champ.wins} win${champ.wins === 1 ? "" : "s"}` : `${races.length} races, every lap of them`}
        aside={next && days != null ? (
          <div className="glass home-next">
            <span className="big">{days}<small>day{days === 1 ? "" : "s"} to {next.year}</small></span>
            <p>{next.race}, {short(start!)}.{test ? ` The cars run first at testing in ${test.place}, from ${short(test.from)}.` : ""}</p>
            <div className="row"><a className="btn" href="#/season">See the {next.year} odds</a><a className="ghost" href="#/replay">Replay a race</a></div>
          </div>
        ) : undefined}
      />
      <PointsRace start={year} ended={final ? year : undefined} planned={(y) => index.calendar.filter((c) => c.year === y).length} />

      <section className="band" aria-labelledby="num-h"><div className="wrapx">
      <div className="sh"><div><h2 id="num-h">{year} in numbers</h2><p>Grand Prix results only.{wait > 0 ? ` ${wait} of ${planned} rounds ${wait === 1 ? "isn't" : "aren't"} in our data yet.` : ""}</p></div></div>
      {failed && <p className="sub" role="alert">Couldn't load this season's results. Try reloading.</p>}
      {!sum && !failed && <Skeleton label="Loading the season" />}

      {sum && (
        <>
          <div className="stats">
            <div className="stat panel"><span className="k">Most wins</span><b className="nm">{leader ? displayName(leader.code, leader.name) : "–"}</b><small>{leader ? `${leader.wins} wins · ${leader.podiums} podiums` : ""}</small></div>
            <div className="stat panel"><span className="k">Different winners</span><b className="num">{sum.winners}</b><small>across {sum.races} Grands Prix</small></div>
            <div className="stat panel model"><span className="k">Our favourite won</span><b className="num">{sum.score.favWon}<em>/{sum.score.races}</em></b><small>pre-race top pick took the win</small></div>
            <div className="stat panel model"><span className="k">Podium picks right</span><b className="num">{pc(sum.score.podiumHits, sum.score.slots)}</b><small>grid order alone: {pc(sum.score.gridHits, sum.score.slots)}</small></div>
          </div>

          <div className="wcols2">
            <div className="panel">
              <div className="ph"><h2>Podiums, {year}</h2><span className="meta">Wins in solid, other podiums lighter</span></div>
              <ul className="podbars">
                {sum.drivers.slice(0, 8).map((d, i) => (
                  <li key={d.code} style={{ ["--tc" as string]: d.color, animationDelay: `${i * 60}ms` }}>
                    <span className="who"><b>{d.code}</b><small>{shortTeam(d.team)}</small></span>
                    <span className="pbar">
                      <i className="w" style={{ width: `${(100 * d.wins) / max}%` }} />
                      <i className="p" style={{ width: `${(100 * (d.podiums - d.wins)) / max}%` }} />
                    </span>
                    <span className="num n">{d.wins}<small>/{d.podiums}</small></span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="panel">
              <div className="ph"><h2>Every winner</h2><span className="meta">Tap a race to replay it</span></div>
              <ol className="ribbon" style={{ ["--rows" as string]: Math.ceil(sum.ribbon.length / 2) }}>
                {sum.ribbon.map((r, i) => (
                  <li key={r.slug} className={i === Math.ceil(sum.ribbon.length / 2) ? "col2" : undefined}><a href={`#/replay/${r.slug}`} aria-label={`${r.race}, won by ${r.winner}. Replay it`} style={{ ["--tc" as string]: r.color }}><span className="num">{r.round}</span><span className="rc">{r.race.replace(" Grand Prix", "")}</span><b>{r.winner}</b></a></li>
                ))}
              </ol>
            </div>
          </div>

          {table && (
            <div className="wcols2 standings">
              <div className="panel">
                <div className="ph"><h2>Drivers' championship</h2><span className="meta">{final ? "Final" : `After round ${table.round}`} · sprints included</span></div>
                <ol className="stand">
                  {table.drivers.slice(0, 10).map((d) => (
                    <li key={d.code} style={{ ["--tc" as string]: teamColor(seat(d)) ?? "#888" }}>
                      <span className="p num">{d.pos}</span><i /><span className="n"><b>{displayName(d.code, d.name)}</b><small>{shortTeam(seat(d))}</small></span>
                      <span className="w num">{d.wins ? `${d.wins} win${d.wins === 1 ? "" : "s"}` : ""}</span><b className="num">{pts(d.points)}</b>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="panel">
                <div className="ph"><h2>Constructors</h2><span className="meta">{final ? "Final" : `After round ${table.round}`}</span></div>
                <ol className="stand">
                  {table.teams.map((t) => (
                    <li key={t.team} style={{ ["--tc" as string]: teamColor(t.team) ?? "#888" }}>
                      <span className="p num">{t.pos}</span><i /><span className="n"><b>{shortTeam(t.team)}</b></span>
                      <span className="w num">{t.wins ? `${t.wins} win${t.wins === 1 ? "" : "s"}` : ""}</span><b className="num">{pts(t.points)}</b>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}

        </>
      )}
      </div></section>

      <Doors year={next?.year} />
    </section>
  );
}
