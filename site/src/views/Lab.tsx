import { useEffect, useState } from "react";
import { loadUndercut, type Undercut } from "../data";
import { TrackOutline } from "./SeasonBrowser";
import { LabTabs } from "./LabTabs";
import "./weekend.css";
import "./gridlab.css";

import { Info } from "../components/Info";
import { TyreWear } from "../components/TyreWear";
import { UndercutCalc } from "./UndercutCalc";
import { THIN, conditionLines, tyreLines, isThin, normalizeProfile, racesWord, sampleSize, type Plan, type Profile } from "../strategy";
import { placeName } from "../names";
export type { Profile } from "../strategy";
export const NAME: Record<string, string> = { S: "Soft", M: "Medium", H: "Hard", I: "Inter", W: "Wet" };
export const COLOR: Record<string, string> = { S: "var(--soft)", M: "var(--med)", H: "var(--hard)", I: "var(--inter)", W: "var(--wet)" };
const pct = (v: number) => `${Math.round(v * 100)}%`;

const plain = (n: string) => n.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function findProfile(data: Record<string, Profile>, initial: { circuit: string; location: string; circuitId?: string | null }, locations: Record<string, string>): string | undefined {
  if (data[initial.circuit]) return initial.circuit;
  return Object.keys(data).find((n) => locations[n] && [initial.circuitId ?? "", initial.location].some((v) => v && plain(locations[n]) === plain(v)));
}

const seqName = (seq: string) => seq.split("-").map((c) => NAME[c] ?? c).join(" → ");

function PlanRow({ pl, of }: { pl: Plan; of: string }) {
  return (
    <div className="plan">
      <div className="plan-h"><b>{seqName(pl.seq)}</b><span>{pct(pl.share)} of {of}{pl.races != null ? ` · ${racesWord(pl.races)}` : ""} · {pl.stops} stop{pl.stops === 1 ? "" : "s"}</span></div>
      <div className="stints" aria-hidden="true">
        {pl.stints.map((len, i) => <i key={i} style={{ flex: len, background: COLOR[pl.seq.split("-")[i]] ?? "var(--dim)" }}>{Math.round(len)}</i>)}
      </div>
      <p className="dimtxt">Typical stints: {pl.stints.map((l) => `${Math.round(l)} lap${Math.round(l) === 1 ? "" : "s"}`).join(", then ")}.</p>
    </div>
  );
}

/** How often stopping first, or staying out, got a car past the one ahead here; and what a stop costs. */
function Duels({ circuit }: { circuit: string }) {
  const [u, setU] = useState<Undercut["circuits"] | null>(null);
  useEffect(() => { loadUndercut().then((x) => setU(x.circuits), () => setU(null)); }, []);
  const c = u?.[circuit];
  if (!c) return null;
  const row = (label: string, [w, n]: [number, number]) => (
    <li key={label}><span>{label}</span><i style={{ width: n ? `${(100 * w) / n}%` : "0%" }} /><b>{n ? `${w} of ${n}` : "–"}</b></li>
  );
  return (
    <>
      <div className="ph"><h2>Undercut or overcut<Info label="pit duels">A pit duel is two cars within 3 s where one stops and the other stops within 3 laps. The car behind either stopped first (undercut) or stayed out longer (overcut), and it worked if it came out ahead once both had stopped. Duels with a safety car between the stops aren't counted.</Info></h2><span className="meta">{c.years[0]}–{c.years[c.years.length - 1]}</span></div>
      <ul className="stopbars duelbars">{row("Stop first", c.undercut)}{row("Stay out", c.overcut)}</ul>
    </>
  );
}

export function Lab({ data, initial, locations, onCircuit }: { data: Record<string, Profile>; initial?: { circuit: string; location: string; circuitId?: string | null }; locations: Record<string, string>; onCircuit?: (circuit: string) => void }) {
  const names = Object.keys(data).sort((a, b) => a.localeCompare(b));
  const start = initial ? findProfile(data, initial, locations) : undefined;
  const [circ, setCirc] = useState(start ?? names[0]);
  // the page sits on the circuit being read, not on whichever track the season is at
  useEffect(() => { onCircuit?.(circ); }, [circ, onCircuit]);
  const p = data[circ] ? normalizeProfile(data[circ]) : undefined;
  const place = locations[circ] ? placeName(locations[circ]) : circ;
  const n = p ? sampleSize(p) : 0;
  const wetYears = p?.wet?.years?.length ? ` (${p.wet.years.join(", ")})` : "";
  return (
    <section>
      <LabTabs on="strategy" />
      <h1 className="ev">Strategy Lab <span>The plans top-10 finishers used at each circuit. A guide to what usually works, not a prediction.</span></h1>
      {initial && !start && <p className="sub" role="status">No past races at {initial.circuit} yet, so here's another circuit to explore.</p>}
      <label className="field labpick">Circuit
        <select aria-label="Circuit" autoComplete="off" value={circ} onChange={(e) => setCirc(e.target.value)}>
          {names.map((nm) => { const q = normalizeProfile(data[nm]); return <option key={nm} value={nm}>{nm} · {racesWord(sampleSize(q))}</option>; })}
        </select>
      </label>
      {p && (
        <>
          <div className="labhead">
            <h2>{place}</h2>
            <p>{p.laps} laps · {p.plans.length ? `${racesWord(n)}${p.dryRaces != null ? " in the dry" : ""}, ${p.years[0]}–${p.years[1]}` : "no dry races on record"}</p>
          </div>
          {p.plans.length > 0 && isThin(p) && <p className="note" role="note">Only {racesWord(n)} here, so read these plans as a hint. A pattern needs {THIN} or more.</p>}
          <div className={`wcols${isThin(p) ? " thin" : ""}`}>
            <div className="panel">
              <div className="ph"><h2>Most used plans</h2><span className="meta">Dry races</span></div>
              {p.plans.length ? p.plans.map((pl) => <PlanRow key={pl.seq} pl={pl} of="top-10 finishers" />) : <p className="sub pad">Every race here was wet, so there is no dry plan to show.</p>}
              {p.wet && p.wet.plans.length > 0 && (
                <>
                  <div className="ph wet-h"><h2>In the wet</h2><span className="meta">{p.wet.races != null ? racesWord(p.wet.races) : "Rain races"}{wetYears}</span></div>
                  {p.wet.plans.map((pl) => <PlanRow key={pl.seq} pl={pl} of={p.wet?.races != null ? "finishers in the wet" : "top-10 finishers"} />)}
                </>
              )}
            </div>
            <div className="panel trackcard">
              {conditionLines(p).length > 0 && (
                <>
                  <div className="ph"><h2>Race conditions</h2><span className="meta">{racesWord(p.conditions!.races)}</span></div>
                  <dl className="conds">
                    {conditionLines(p).map((c) => <div key={c.k}><dt>{c.k}<Info label={c.k.toLowerCase()}>{c.note}</Info></dt><dd>{c.v}</dd></div>)}
                  </dl>
                </>
              )}
              {p.tyres && Object.keys(p.tyres.compounds).length > 0 && (
                <>
                  <div className="ph">
                    <h2>Tyre wear<Info label="the tyre wear model">
                      Seconds a lap each compound loses as it ages, from green-flag laps in dry races here ({p.tyres.stints} stints, {racesWord(p.tyres.races)}), with the {p.tyres.fuel.toFixed(2)} s a lap that fuel burn and track grip give back taken out.
                      {p.tyres.checked && ` Tested on ${p.tyres.checked.years.join(", ")} races it had not seen: given a stint's first 3 laps it called the rest within ${p.tyres.checked.model.toFixed(2)} s a lap on average, against ${p.tyres.checked.baseline.toFixed(2)} s for a ${p.tyres.checked.baselineName}.`}
                    </Info></h2>
                    <span className="meta">Fuel-corrected</span>
                  </div>
                  <TyreWear t={p.tyres} />
                  {tyreLines(p.tyres).length > 0 && <ul className="tw-notes">{tyreLines(p.tyres).map((l) => <li key={l}>{l}</li>)}</ul>}
                </>
              )}
              <div className="ph"><h2>How many stops</h2>{p.dryRaces != null && <span className="meta">Dry races</span>}</div>
              <ul className="stopbars">
                {Object.entries(p.stops).map(([k, v]) => (
                  <li key={k}><span>{k} stop{k === "1" ? "" : "s"}</span><i style={{ width: pct(v) }} /><b>{pct(v)}</b></li>
                ))}
              </ul>
              <Duels circuit={circ} />
              <TrackOutline circuit={circ} className="outline" />
            </div>
          </div>
          {p.tyres && Object.keys(p.tyres.compounds).length > 0 && <UndercutCalc key={circ} t={p.tyres} place={place} />}
        </>
      )}
    </section>
  );
}
