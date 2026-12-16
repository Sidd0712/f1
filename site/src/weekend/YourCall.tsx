import { useState } from "react";
import type { CalendarEntry } from "../data";
import type { Pred } from "../model/podium";
import { lockAt, raceSlug, readPicks, savePick, timed } from "./picks";
import "./yourcall.css";

const when = (ms: number, withTime: boolean) => new Date(ms).toLocaleString("en-GB", withTime ? { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** three podium slots the fan fills before lights out, set against the model's three */
export function YourCall({ race, preds, colors, now, name }: { race: CalendarEntry; preds: Pred[]; colors: Record<string, { color: string }>; now: Date; name: (code: string) => string }) {
  const slug = raceSlug(race);
  const ours = [...preds].sort((a, b) => b.p - a.p).slice(0, 3).map((p) => p.driver);
  const [mine, setMine] = useState<string[]>(() => readPicks()[slug]?.mine ?? ["", "", ""]);
  const lock = lockAt(race);
  const locked = lock != null && now.getTime() >= lock;
  const field = [...preds].sort((a, b) => a.grid - b.grid);
  const set = (i: number, d: string) => {
    const next = mine.map((x, j) => (j === i ? d : x === d ? "" : x));
    setMine(next);
    if (next.every(Boolean)) savePick({ slug, race: race.race, mine: next, model: ours, at: now.toISOString() });
  };
  const done = mine.every(Boolean);
  const same = done ? mine.filter((d) => ours.includes(d)).length : 0;
  return (
    <div className="wrapx">
      <div className="yc panel" aria-labelledby="yc-h">
        <div className="yc-t">
          <h2 id="yc-h">Your podium</h2>
          <p>{locked ? "Locked at lights out." : lock ? (timed(race) ? `Locks at lights out, ${when(lock, true)}.` : `Locks on race day, ${when(lock, false)}.`) : "Locks at lights out."} Graded against ours on the Scorecard.</p>
        </div>
        <ol className="yc-slots">
          {mine.map((d, i) => (
            <li key={i} style={{ ["--tc" as string]: d ? colors[d]?.color ?? "#888" : "transparent" }}>
              <span className="yc-p">P{i + 1}</span>
              {locked ? <b>{d || "–"}</b> : (
                <select aria-label={`Your P${i + 1}`} value={d} onChange={(e) => set(i, e.target.value)}>
                  <option value="">Pick a driver</option>
                  {field.map((p) => <option key={p.driver} value={p.driver}>{p.driver} · {name(p.driver)}</option>)}
                </select>
              )}
            </li>
          ))}
        </ol>
        <div className="yc-us">
          <span>Ours</span>
          <span className="yc-codes">{ours.map((d) => <b key={d} style={{ ["--tc" as string]: colors[d]?.color ?? "#888" }}>{d}</b>)}</span>
          {done && <small>{same === 3 ? "Same three as us." : same === 0 ? "Not one in common." : `${same} in common.`}</small>}
        </div>
      </div>
    </div>
  );
}
