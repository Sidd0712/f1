import { shortTeam } from "../names";
import { useEffect, useState } from "react";
import { loadMeta, loadResult, type SiteIndex } from "../data";
import { summarize, type SeasonSummary } from "../weekend/season";
import { Hero } from "../components/Hero";
import { Skeleton } from "../components/Skeleton";
import { formatDay } from "../components/Shell";
import "./season.css";

export function SeasonWrap({ index }: { index: SiteIndex }) {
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
  const lastWin = sum?.ribbon[sum.ribbon.length - 1];
  const max = Math.max(1, ...(sum?.drivers.slice(0, 8).map((d) => d.podiums) ?? [1]));
  const table = index.standings && index.standings.year === year ? index.standings : null;
  const champ = table?.drivers[0];
  const final = table ? table.round >= planned : false;
  const colorOf = (code: string) => sum?.drivers.find((d) => d.code === code)?.color;
  const teamColor = (team: string) => sum?.drivers.find((d) => d.team === team || team.startsWith(d.team) || d.team.startsWith(team))?.color;
  const pts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const pc = (a: number, b: number) => `${Math.round((100 * a) / Math.max(b, 1))}%`;

  return (
    <section className="wrap wk">
      <Hero
        circuit={lastRace?.circuit ?? ""}
        title={champ ? champ.name : "Season wrap"}
        subtitle={champ ? `${year} ${final ? "World Champion" : "championship leader"} · ${pts(champ.points)} points · ${champ.wins} win${champ.wins === 1 ? "" : "s"}` : `Season ${year} · ${races.length} races in the data`}
        aside={
          <div className="glass">
            {lastRace && lastWin ? (
              <p className="hero-sub2">Last race in the data: <b>{lastRace.race}</b>, {formatDay(lastRace.date)}, won by <b>{lastWin.winner}</b>.</p>
            ) : (
              <p className="hero-sub2">Every race of {year} is in the data.</p>
            )}
            <div className="row">
              <a className="btn" href="#/replay">Replay any race</a>
              <a className="ghost" href="#/lab">Strategy Lab</a>
            </div>
          </div>
        }
      />
      <div className="wrapx wbody">
      {failed && <p className="sub" role="alert">Couldn't load this season's results. Try reloading.</p>}
      {!sum && !failed && <Skeleton label="Loading the season" />}

      {sum && (
        <>
          {table && (
            <div className="wcols2 standings">
              <div className="panel">
                <div className="ph"><h2>Drivers' championship</h2><span className="meta">{final ? "Final" : `After round ${table.round}`} · sprints included</span></div>
                <ol className="stand">
                  {table.drivers.slice(0, 10).map((d) => (
                    <li key={d.code} style={{ ["--tc" as string]: colorOf(d.code) ?? "#888" }}>
                      <span className="p num">{d.pos}</span><i /><span className="n"><b>{d.name}</b><small>{d.team}</small></span>
                      <span className="w num">{d.wins ? `${d.wins} win${d.wins === 1 ? "" : "s"}` : ""}</span><b className="num">{pts(d.points)}</b>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="panel">
                <div className="ph"><h2>Constructors</h2><span className="meta">{final ? "Final" : `After round ${table.round}`}</span></div>
                <ol className="stand">
                  {table.teams.slice(0, 10).map((t) => (
                    <li key={t.team} style={{ ["--tc" as string]: teamColor(t.team) ?? "#888" }}>
                      <span className="p num">{t.pos}</span><i /><span className="n"><b>{t.team}</b></span>
                      <span className="w num">{t.wins ? `${t.wins} win${t.wins === 1 ? "" : "s"}` : ""}</span><b className="num">{pts(t.points)}</b>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}

          <div className="stats">
            <div className="stat panel"><span className="k">Most wins</span><b className="num" style={{ color: leader?.color }}>{leader?.code ?? "–"}</b><small>{leader ? `${leader.wins} wins · ${leader.podiums} podiums` : ""}</small></div>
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

          <p className="sub note">
            {table ? "Podiums and winners below are Grand Prix finishes only." : "Results are Grand Prix finishes only, without sprints, so this is not the championship table."}
            {planned > races.length && ` ${planned - races.length} of ${planned} scheduled rounds aren't in the data yet.`}
            {" "}Predictions for every race of next season are on the <a href="#/season">season ahead</a> page.
          </p>
        </>
      )}
      </div>
    </section>
  );
}
