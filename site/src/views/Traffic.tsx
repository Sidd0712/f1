import { useEffect, useState } from "react";
import { loadTraffic, type TrafficCost } from "../data";
import { Term } from "../components/Term";

type Costs = Record<string, { old?: TrafficCost; new?: TrafficCost }>;
const s = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;

/** what running right behind another car costs at this circuit, next to the others */
export function TrafficView({ all, id }: { all: Costs; id: string }) {
  const here = all[id], old = here?.old;
  if (!old) return null;
  const ranked = Object.values(all).flatMap((c) => (c.old ? [c.old.cost] : [])).sort((a, b) => b - a);
  const rank = ranked.indexOf(old.cost) + 1, third = rank / ranked.length;
  const sure = old.lo > 0;
  const years = old.years.length > 1 ? `${old.years[0]}–${old.years[old.years.length - 1]}` : `${old.years[0]}`;
  const now = here.new;
  return (
    <div className="panel cz-air">
      <span className="big">{sure ? `${s(old.cost)} s` : "Unclear"}<small>{sure ? "a lap" : "too few laps to say"}</small></span>
      <div>
        <h3>The cost of following</h3>
        <p>{sure ? <>That is what sitting within a second of the car ahead took off a driver's pace here{ranked.length > 5 && third <= 1 / 3 ? ", among the most of any circuit" : ranked.length > 5 && third > 2 / 3 ? ", among the least of any circuit" : ""}. Some of it is <Term id="dirty-air">dirty air</Term>, some is simply being held up.</> : <>Laps close behind another car were no clearly slower than laps in the open.</>}
          {now && ` In 2026 it was ${now.lo > 0 ? `${s(now.cost)} s` : "too close to call"}.`}</p>
        <p className="f">{years}, against the same driver on the same tyres with three clear seconds ahead. {sure && `Likely between ${s(old.lo)} and ${s(old.hi)} s.`}</p>
      </div>
    </div>
  );
}

export function Traffic({ id }: { id: string }) {
  const [all, setAll] = useState<Costs | null>(null);
  useEffect(() => { loadTraffic().then(setAll, () => setAll(null)); }, []);
  return all ? <TrafficView all={all} id={id} /> : null;
}
