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
  const pc = (a: number, b: number) => `${Math.round((100 * a) / Math.max(b, 1))}%`;

  return (
    <section className="wrap wk">
      <Hero
        circuit={lastRace?.circuit ?? ""}
        title="Season wrap"
        subtitle={`Season ${year} · ${races.length} races in the data`}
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
                    <span className="who"><b>{d.code}</b><small>{d.team}</small></span>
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
              <ol className="ribbon">
                {sum.ribbon.map((r) => (
                  <li key={r.slug}><a href={`#/replay/${r.slug}`} title={`${r.race}: ${r.winner}`} style={{ ["--tc" as string]: r.color }}><span className="num">R{r.round}</span><b>{r.winner}</b></a></li>
                ))}
              </ol>
            </div>
          </div>

          <p className="sub note">
            Results are Grand Prix finishes only, without sprints, so this is not the championship table.
            {planned > races.length && ` ${planned - races.length} of ${planned} scheduled rounds aren't in the data yet.`}
            {" "}Predictions for every race of next season are on the <a href="#/season">season ahead</a> page.
          </p>
        </>
      )}
      </div>
    </section>
  );
}
