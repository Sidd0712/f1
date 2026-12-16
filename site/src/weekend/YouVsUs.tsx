import { useMemo } from "react";
import type { ScoredRace } from "../data";
import { grade, readPicks } from "./picks";
import "./yourcall.css";

/** the fan's podium calls graded next to ours; nothing shows until they've made one */
export function YouVsUs({ races, color }: { races: ScoredRace[]; color: (d: string) => string }) {
  const rows = useMemo(() => grade(readPicks(), races), [races]);
  if (!rows.length) return null;
  const you = rows.reduce((a, r) => a + r.you, 0), us = rows.reduce((a, r) => a + r.us, 0);
  const lead = you === us ? "Level" : you > us ? `You lead by ${you - us}` : `We lead by ${us - you}`;
  return (
    <div className="panel yvu" aria-labelledby="yvu-h">
      <div className="yvu-h">
        <h2 id="yvu-h" className="sc-h">You against us</h2>
        <div className="yvu-score" aria-label={`You ${you}, Undercut ${us}, over ${rows.length} races`}>
          <span><small>You</small><b>{you}</b></span>
          <span><small>Undercut</small><b>{us}</b></span>
          <em>{lead} · {rows.length} race{rows.length === 1 ? "" : "s"}</em>
        </div>
      </div>
      <ol className="yvu-list">
        {rows.map((r) => (
          <li key={r.slug}>
            <span className="nm"><b>{r.race}</b><small>Round {r.round} · {r.year}</small></span>
            <span className="mine">{r.mine.map((m) => {
              const hit = m.finish != null && m.finish <= 3;
              return <span key={m.driver} className={hit ? "hit" : "miss"}><i style={{ background: color(m.driver) }} />{m.driver}{m.finish === undefined ? "" : m.finish === null ? " DNF" : ` P${m.finish}`}</span>;
            })}</span>
            <span className="vs"><b>{r.you}</b><small>you</small></span>
            <span className="vs us"><b>{r.us}</b><small>us</small></span>
          </li>
        ))}
      </ol>
    </div>
  );
}
