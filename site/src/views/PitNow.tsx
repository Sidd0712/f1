import { useEffect, useMemo, useState } from "react";
import { Term } from "../components/Term";
import type { Car } from "../data";
import { pitLoss, rejoin, rejoinCheck, type Rejoin } from "../replay/pitnow";
import "./pitnow.css";

const TYRE: Record<string, string> = { S: "var(--soft)", M: "var(--med)", H: "var(--hard)", I: "var(--inter)", W: "var(--wet)" };
const s1 = (v: number) => `${v.toFixed(1)}s`;

/** The driver most likely to be thinking about a stop: the oldest tyres in the top ten. */
export function likelyStopper(cars: Car[]): string | null {
  const run = cars.filter((c) => !c.out && c.pos != null && c.pos <= 10 && !c.pit);
  return [...run].sort((a, b) => (b.age ?? 0) - (a.age ?? 0) || a.pos! - b.pos!)[0]?.d ?? null;
}

/** Seconds-behind-the-leader ruler around the stop: where the car is now, and the gap it drops into. */
function Ruler({ cars, r, colors }: { cars: Car[]; r: Rejoin; colors: Record<string, string> }) {
  const me = cars.find((c) => c.d === r.driver)!;
  // wide enough for the car the driver drops in behind and the one they stay ahead of
  const lo = Math.min(me.lead! - 4, r.ahead ? r.lead - r.ahead.gap - 2 : Infinity);
  const hi = Math.max(r.lead + 5, r.behind ? r.lead + r.behind.gap + 2 : -Infinity);
  const W = 340;
  const x = (l: number) => ((l - lo) / (hi - lo)) * W;
  const near = cars.filter((c) => !c.out && c.lead != null && c.d !== r.driver && c.lead >= lo && c.lead <= hi).sort((a, b) => a.lead! - b.lead!);
  // names drop to a lower row when they'd touch the one before
  const rows: number[] = [];
  const ends = [-Infinity, -Infinity, -Infinity];
  for (const c of near) {
    const at = x(c.lead!);
    const row = Math.max(0, ends.findIndex((e) => at - e > 26));
    rows.push(row);
    ends[row] = at;
  }
  return (
    <svg className="pn-ruler" viewBox={`-14 0 ${W + 28} 82`} role="img" aria-label={`${r.driver} drops from P${r.from} to P${r.to}`}>
      <line x1={0} x2={W} y1={40} y2={40} className="axis" />
      <path d={`M${x(me.lead!)} 30 C ${x(me.lead!) + 20} 6, ${x(r.lead) - 20} 6, ${x(r.lead)} 30`} className="arc" />
      {near.map((c, i) => (
        <g key={c.d} transform={`translate(${x(c.lead!)} 40)`}>
          <circle r={5} fill={colors[c.d] ?? "#888"} />
          <text y={21 + rows[i] * 12} textAnchor="middle">{c.d}</text>
        </g>
      ))}
      <g transform={`translate(${x(me.lead!)} 40)`} className="now"><circle r={6} fill={colors[r.driver] ?? "#888"} /></g>
      <g transform={`translate(${x(r.lead)} 40)`} className="ghost"><circle r={7} stroke={colors[r.driver] ?? "#888"} /><text y={-14} textAnchor="middle">{r.driver}</text></g>
    </svg>
  );
}

export function PitNow({ cars, circuit, lap, last, sc, colors, onGhost, mine }: {
  /** the fan's own driver: asked about first, when running */
  mine?: string;
  cars: Car[]; circuit: string; lap: number; last: number; sc: boolean; colors: Record<string, string>;
  onGhost?: (g: { d: string; lead: number } | null) => void;
}) {
  const running = cars.filter((c) => !c.out && c.pos != null).sort((a, b) => a.pos! - b.pos!);
  const [pick, setPick] = useState<string | null>(null);
  const ok = (d: string | null | undefined) => !!d && running.some((c) => c.d === d && !c.pit);
  const driver = pick && running.some((c) => c.d === pick) ? pick : ok(mine) ? mine! : likelyStopper(cars);
  const L = pitLoss(circuit);
  const stopped = running.find((c) => c.d === driver)?.pit ?? false;
  const r = useMemo(() => (driver && lap > 0 && !stopped ? rejoin(cars, driver, L.loss, sc) : null), [cars, driver, L.loss, sc, lap, stopped]);
  useEffect(() => {
    onGhost?.(r ? { d: r.driver, lead: r.lead } : null);
    return () => onGhost?.(null);
  }, [r?.driver, r?.lead]); // eslint-disable-line react-hooks/exhaustive-deps

  if (lap === 0) return <p className="empty">Start the race to see where each driver would come out of the pits.</p>;
  if (lap >= last) return <p className="empty">The race is over.</p>;
  const me = running.find((c) => c.d === driver);
  const chk = rejoinCheck(sc);
  const pc = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="pn">
      <div className="pn-pick" role="radiogroup" aria-label="Driver">
        {running.map((c) => (
          <button key={c.d} role="radio" aria-checked={c.d === driver} className={c.d === driver ? "on" : ""} style={{ ["--tc" as string]: colors[c.d] ?? "#888" }} onClick={() => setPick(c.d)}><i />{c.d}</button>
        ))}
      </div>
      {r && me ? (
        <>
          <div className="pn-head">
            <span className="pn-q">If {r.driver} pitted at the end of lap {lap}</span>
            <span className="pn-move num"><b>P{r.from}</b><i aria-hidden="true">→</i><b className={r.to > r.from ? "down" : ""}>P{r.to}</b></span>
          </div>
          <Ruler cars={cars} r={r} colors={colors} />
          <p className="pn-line">
            {r.ahead ? <>Comes out <b className="num">{s1(r.ahead.gap)}</b> behind <b>{r.ahead.d}</b></> : <>Comes out still leading</>}
            {r.behind && <>{r.ahead ? " and " : ", "}<b className="num">{s1(r.behind.gap)}</b> ahead of <b>{r.behind.d}</b></>}.
            {r.ahead && r.ahead.cmp && <> {r.ahead.d} is on {r.ahead.age ?? "?"}-lap-old <span className="pn-t" style={{ color: TYRE[r.ahead.cmp] }}>{r.ahead.cmp}</span> tyres{me.cmp && <> and {r.driver} has done {me.age ?? "?"} laps on <span className="pn-t" style={{ color: TYRE[me.cmp] }}>{me.cmp}</span></>}.</>}
          </p>
          {r.passedBy.length > 0 && <p className="pn-line dim">{r.passedBy.length === 1 ? `${r.passedBy[0]} goes by` : `${r.passedBy.slice(0, -1).join(", ")} and ${r.passedBy[r.passedBy.length - 1]} go by`} while {r.driver} is in the lane.</p>}
          <dl className="pn-facts">
            <div><dt><Term id="pit-loss">Time in the pits</Term></dt><dd className="num">{s1(r.loss)}{sc && <small> under the safety car</small>}</dd></div>
            <div><dt>A slow or quick stop</dt><dd className="num">{r.range[0] === r.range[1] ? `Still P${r.range[0]}` : `P${r.range[0]} to P${r.range[1]}`}</dd></div>
          </dl>
          <p className="pn-note">
            {L.measured ? `A stop here has cost ${s1(L.loss)} in the lane and on the slow in- and out-laps, middle of ${L.n} stops since ${L.years[0]}.` : `No stops measured here yet, so this uses ${s1(L.loss)}, the middle of every circuit.`}
            {sc ? " Under a safety car we take a bit over half of that, since the field is crawling." : ""} Everyone else's gaps stay as they are at the line; tyres and traffic after the stop aren't counted.
            {chk && ` Tried on ${chk.stops.toLocaleString("en-GB")} real stops${sc ? " under a safety car" : ""}, it named the exact place ${pc(chk.exact)} of the time and was within one place ${pc(chk.within1)}.`}
          </p>
        </>
      ) : <p className="empty">{stopped ? `${driver} has just been in for tyres this lap. Step on a lap to see the next stop.` : "Pick a driver who's running."}</p>}
    </div>
  );
}
