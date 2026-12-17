import type { Duel } from "../data";
import { Term } from "../components/Term";

/**
 * The pit duels settled by this lap: two cars within 3 s, one stops first, the other within 3 laps. The car that
 * was behind either stopped first (undercut) or stayed out (overcut); it worked if it came out ahead.
 */
export function PitDuels({ duels, lap, colors }: { duels: Duel[]; lap: number; colors: Record<string, string> }) {
  const done = duels.filter((x) => x.settled <= lap).reverse();
  if (!done.length) return <p className="pd-empty">No pit duels settled yet. One counts when two cars within 3 s stop within 3 laps of each other.</p>;
  return (
    <div className="pd">
      <h3 className="pd-h">Pit duels so far: <Term id="undercut">undercuts</Term> and <Term id="overcut">overcuts</Term></h3>
      <ul>
        {done.map((x) => (
          <li key={`${x.a}${x.d}${x.first}`} className={x.worked ? "won" : "lost"}>
            <span className="pd-pair">
              <b style={{ ["--tc" as string]: colors[x.a] ?? "#888" }}>{x.a}</b>
              <span className="pd-how">{x.how === "undercut" ? "stopped first on" : "stayed out on"}</span>
              <b style={{ ["--tc" as string]: colors[x.d] ?? "#888" }}>{x.d}</b>
            </span>
            <span className="pd-out">{x.worked ? "Got ahead" : "Stayed behind"}</span>
            <span className="pd-sub num">
              Laps {x.first} and {x.second} · {x.before.toFixed(1)}s behind before{x.after != null ? `, ${Math.abs(x.after).toFixed(1)}s ${x.after >= 0 ? "ahead" : "behind"} after` : ""}{x.sc ? " · safety car" : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
