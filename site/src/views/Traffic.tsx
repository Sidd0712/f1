import { useEffect, useState } from "react";
import { loadTraffic, type TrafficCost } from "../data";
import { Term } from "../components/Term";

type Costs = Record<string, { old?: TrafficCost; new?: TrafficCost }>;
const s = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;

/** what running right behind another car costs at this circuit, next to the others */
export function TrafficView({ all, id }: { all: Costs; id: string }) {
  const clear = (t?: TrafficCost) => (t && t.lo > 0 ? t : undefined);
  const era = (["old", "new"] as const).find((e) => clear(all[id]?.[e]));
  if (!era) return null;
  const c = all[id][era]!, now = era === "old" ? all[id].new : undefined;
  const ranked = Object.values(all).flatMap((x) => (x[era] ? [x[era]!.cost] : [])).sort((a, b) => b - a);
  const third = (ranked.indexOf(c.cost) + 1) / ranked.length;
  const years = c.years.length > 1 ? `${c.years[0]}–${c.years[c.years.length - 1]}` : `${c.years[0]}`;
  return (
    <div className="panel cz-air">
      <span className="big">{s(c.cost)} s<small>a lap</small></span>
      <div>
        <h3>The cost of following</h3>
        <p>That is what sitting within a second of the car ahead took off a driver's pace here{ranked.length > 5 && third <= 1 / 3 ? ", among the most of any circuit" : ranked.length > 5 && third > 2 / 3 ? ", among the least of any circuit" : ""}. Some of it is <Term id="dirty-air">dirty air</Term>, some is simply being held up.
          {now && ` In 2026 it was ${now.lo > 0 ? `${s(now.cost)} s` : "too close to call"}.`}</p>
        <p className="f">{years}, against the same driver on the same tyres with three clear seconds ahead. Likely between {s(c.lo)} and {s(c.hi)} s.</p>
      </div>
    </div>
  );
}

export function Traffic({ id }: { id: string }) {
  const [all, setAll] = useState<Costs | null>(null);
  useEffect(() => { loadTraffic().then(setAll, () => setAll(null)); }, []);
  return all ? <TrafficView all={all} id={id} /> : null;
}
