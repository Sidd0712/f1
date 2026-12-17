import { useEffect, useState, type ReactNode } from "react";
import type { Standings } from "../data";
import { championship, type Championship } from "../season/championship";
import type { RaceCall } from "../season/forecast";
import "./title.css";
import { mineKind, useMine } from "../mine";
import "../components/mine.css";

const GREY = "#888";

/** title chance as people say it: "<1%" rather than a misleading 0%, ">99%" until it's settled */
export function titlePct(p: number, alive = true): string {
  if (!alive) return "Out";
  if (p >= 0.995 && p < 1) return ">99%";
  if (p < 0.005) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export const ordinal = (n: number) => {
  const t = n % 100, u = n % 10;
  return `${n}${t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"}`;
};
const pts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** runs the season simulation off the first paint: a few thousand seasons take a moment */
export function useChampionship(calls: RaceCall[], standings: Standings | null | undefined, doubt?: Record<string, number>): Championship | null {
  const [out, setOut] = useState<Championship | null>(null);
  const key = calls.map((c) => `${c.race.round}:${c.basis}:${c.preds.map((p) => p.p.toFixed(4)).join(",")}`).join("|") + `#${standings?.year}-${standings?.round}` + JSON.stringify(doubt ?? null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { if (alive) setOut(championship(calls, standings, { sims: 3000, doubt })); }, 0);
    return () => { alive = false; clearTimeout(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

type Row = { id: string; name: string; sub: string; color: string; now: number; mean: number; lo: number; hi: number; title: number; alive: boolean; mine?: "driver" | "team" | null; rank?: number };

function Table({ label, rows, max, started }: { label: string; rows: Row[]; max: number; started: boolean }) {
  const x = (v: number) => `${(v / Math.max(max, 1)) * 100}%`;
  return (
    <div className="panel tt" role="table" aria-label={label}>
      <div className="tr head" role="row">
        <span role="columnheader">{label}</span>
        <span role="columnheader">{started ? "Points now → likely final" : "Likely final points"}</span>
        <span role="columnheader" className="r">Title</span>
      </div>
      {rows.map((r) => (
        <div className={`tr${r.alive ? "" : " out"}${r.mine === "driver" ? " is-mine" : r.mine === "team" ? " is-mate" : ""}`} style={{ ["--tc" as string]: r.color }} role="row" key={r.id} data-testid="title-row">
          <span role="cell" className="who"><i style={{ background: r.color }} /><span><b>{r.name}</b><small>{r.rank ? `${ordinal(r.rank)} most likely · ` : ""}{r.sub}</small></span></span>
          <span role="cell" className="rng" aria-label={`${pts(r.now)} points now, likely ${Math.round(r.lo)} to ${Math.round(r.hi)} at the end`}>
            <span className="track">
              {started && r.now > 0 && <i className="now" style={{ width: x(r.now) }} />}
              <em className="rg" style={{ left: x(r.lo), width: `calc(${x(r.hi - r.lo)} + 2px)` }} />
              <em className="mid" style={{ left: x(r.mean) }} />
            </span>
            <small>{started ? `${pts(r.now)} → ` : ""}{Math.round(r.lo)}–{Math.round(r.hi)}</small>
          </span>
          <b role="cell" className={`r pc${r.alive && r.title < 0.005 ? " lo" : ""}`}>{titlePct(r.title, r.alive)}</b>
        </div>
      ))}
    </div>
  );
}

export function TitleOdds({ odds, displayName, colors, year, picker }: { odds: Championship | null; displayName: (code: string) => string; colors: Record<string, { color: string }>; year: number; picker?: ReactNode }) {
  const [all, setAll] = useState(false);
  const mine = useMine();
  const started = !!odds && odds.fromRound > 0;
  const teamColor = (team: string) => colors[odds?.drivers.find((d) => d.team === team)?.driver ?? ""]?.color ?? GREY;
  return (
    <section className="band" aria-labelledby="title-h">
      <div className="wrapx">
        <div className="sh">
          <div>
            <h2 id="title-h">Championship</h2>
            <p>
              {odds?.decided
                ? `${displayName(odds.decided)} can no longer be caught.`
                : `We play out the ${started ? `${odds!.racesLeft} races left` : `${year} season`} ${odds ? odds.sims.toLocaleString("en-GB") : "3,000"} times, race by race${odds?.sprintsLeft ? `, ${odds.sprintsLeft} sprints included` : ""}. Each run also draws its own pecking order, because ${started ? "cars still change through a season" : `nobody knows yet how quick the ${year} cars are`}.`}
            </p>
          </div>
          {picker}
        </div>
        {!odds ? (
          <div className="tt-wait" aria-busy="true">Playing out the season…</div>
        ) : (
          <div className="tgrid">
            <div>
              <Table
                label="Drivers"
                started={started}
                max={Math.max(...odds.drivers.map((d) => d.hi), 1)}
                rows={odds.drivers.map((d, i) => ({ id: d.driver, name: displayName(d.driver), sub: d.team, color: colors[d.driver]?.color ?? GREY, ...d, mine: mineKind(mine, d.driver), rank: i + 1 }))
                  // the top ten, and the fan's driver wherever they are
                  .filter((r, i) => all || i < 10 || r.mine === "driver").map((r) => ({ ...r, rank: !all && r.rank > 10 ? r.rank : undefined }))}
              />
              {odds.drivers.length > 10 && <button className="ghost tt-more" onClick={() => setAll(!all)}>{all ? "Top 10 only" : `All ${odds.drivers.length} drivers`}</button>}
            </div>
            <Table
              label="Constructors"
              started={started}
              max={Math.max(...odds.teams.map((t) => t.hi), 1)}
              rows={odds.teams.map((t) => ({ id: t.team, name: t.team, sub: odds.drivers.filter((d) => d.team === t.team && d.mean > d.now).map((d) => d.driver).join(" · "), color: teamColor(t.team), ...t, mine: mine?.team === t.team ? "driver" as const : null }))}
            />
          </div>
        )}
        <p className="tt-foot">
          The bar is the points range we'd expect 8 times in 10, the tick the average.{started ? " The solid part is points already scored." : ""} Each race is drawn from the same podium chances as the race calls, with a 7% retirement rate; sprints use the same pace. Title chances move after every race as the standings and form update. Ties go to most wins.
        </p>
      </div>
    </section>
  );
}
