import type { ReactNode } from "react";
import { Dumbbell } from "../components/Dumbbell";
import { Calibration, type CalBin } from "../components/Calibration";
import "./weekend.css";

type Row = Record<string, any>;
export type HowData = { live: Row[]; podium: Row[]; bands: Row[]; calibration?: CalBin[] };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;
const pts = (v: number) => { const t = Math.round(Math.abs(v) * 1000 + 1e-9) / 10; return `${v < 0 ? "-" : "+"}${t.toFixed(1)} points`; };

function LiveCard({ r, what, base }: { r: Row; what: string; base: string }) {
  return (
    <div className="panel claim">
      <h2>{what}</h2>
      <p className="lead">{pts(r.Gain).replace(" points", "")}<small> points of accuracy</small></p>
      <p>We get it right {pct(r.Model)} of the time, against {pct(r.RunningOrder)} for {base}: <b>{pts(r.Gain)}</b> over {r.Races} races.</p>
      <p className="range">95% range for the gain, resampling whole races: <b>{pts(r.CI_Lo)} to {pts(r.CI_Hi)}</b>.</p>
      <Dumbbell rows={[{ label: "Right", ours: r.Model, base: r.RunningOrder }]} min={0.5} max={1} ticks={[0.5, 0.6, 0.7, 0.8, 0.9, 1]} fmt={pct} tip={pct1} label={`${what}: ours ${pct1(r.Model)} against ${pct1(r.RunningOrder)}`} oursName="Ours" baseName={base[0].toUpperCase() + base.slice(1)} />
      <details>
        <summary>Details</summary>
        <p>Every number comes from walk-forward testing: each season is predicted by a model trained only on earlier seasons.</p>
      </details>
    </div>
  );
}

export function HowWeKnow({ data, foot }: { data: HowData; foot?: ReactNode }) {
  const live = (t: string, w: string) => data.live.find((r) => r.Target === t && r.Window === w);
  const podium = live("Podium", "0-50%");
  const winner = live("Winner", "70-100%");
  const pool = (m: string) => {
    const rows = data.podium.filter((r) => r.Model === m && r.Year > 0);
    const n = rows.reduce((a, r) => a + r.Races, 0);
    return { n, brier: rows.reduce((a, r) => a + r.brier * r.Races, 0) / Math.max(n, 1), years: rows.map((r) => r.Year) };
  };
  const ours = pool("model"), slot = pool("slot");
  const briers = data.podium.filter((r) => r.Year > 0 && (r.Model === "model" || r.Model === "slot")).map((r) => r.brier as number);
  const blo = Math.floor(Math.min(0.05, ...briers) * 100) / 100, bhi = Math.ceil(Math.max(0.07, ...briers) * 100) / 100;
  // the bin nearest a 30% chance, as the plain-language example
  const mid = data.calibration?.length ? data.calibration.reduce((a, b) => (Math.abs(b.predicted - 0.3) < Math.abs(a.predicted - 0.3) ? b : a)) : null;
  const bands = ["High", "Medium", "Low"].map((b) => data.bands.find((r) => r.Band === b)).filter(Boolean) as Row[];
  return (
    <section className="how">
      <h1 className="ev">How we know <span>Every number here is checked against a simple baseline</span></h1>
      <div className="claims">
        {ours.n > 0 && (
          <div className="panel claim">
            <h2>Podium chances before the race</h2>
            <p>Across {ours.n} races since {Math.min(...ours.years)}, our pre-race podium chances landed closer to what happened than the grid slot alone, with {Math.round((1 - ours.brier / slot.brier) * 100)}% less error.</p>
            <Dumbbell
              rows={data.podium.filter((r) => r.Model === "model" && r.Year > 0).sort((a, b) => a.Year - b.Year).map((r) => ({ label: String(r.Year), ours: r.brier, base: data.podium.find((x) => x.Model === "slot" && x.Year === r.Year)?.brier ?? null }))}
              min={blo} max={bhi} ticks={Array.from({ length: Math.round((bhi - blo) * 100) + 1 }, (_, i) => blo + i / 100)} fmt={(v) => v.toFixed(2)} tip={(v) => v.toFixed(4)}
              label="Podium error by season, ours against grid slot alone; lower is better" oursName="Ours" baseName="Grid slot alone · lower is better"
            />
            <details>
              <summary>Details</summary>
              <p>Error is the Brier score, the average squared gap between the chance we gave and what happened. Season by season: {data.podium.filter((r) => r.Model === "model" && r.Year > 0).sort((a, b) => a.Year - b.Year).map((r) => `${r.Year} ${r.brier.toFixed(4)}`).join(", ")}.</p>
            </details>
          </div>
        )}
        {data.calibration && data.calibration.length > 0 && (
          <div className="panel claim">
            <h2>Do our podium chances mean what they say?</h2>
            <p>When we gave a driver about a {pct(mid!.predicted)} chance, they made the podium {pct(mid!.observed)} of the time. {data.calibration.reduce((a, b) => a + b.n, 0).toLocaleString("en-GB")} pre-race chances, each made before the race with a model that hadn't seen it.</p>
            <Calibration bins={data.calibration} />
          </div>
        )}
        {podium && <LiveCard r={podium} what="Who finishes on the podium, first half of the race" base="the current running order" />}
        {winner && <LiveCard r={winner} what="Who wins, last 30% of the race" base="whoever is leading" />}
        {bands.length > 0 && (
          <div className="panel claim">
            <h2>Battles: will they get past in the next 5 laps?</h2>
            <p>{bands.map((b) => `When we said ${b.Band.toLowerCase()} (${pct(b.P_Lo)} to ${pct(b.P_Hi)}), a pass happened ${pct(b.ObservedRate)} of the time`).join(". ")}.</p>
            <Dumbbell
              rows={bands.map((b) => ({ label: b.Band, ours: b.ObservedRate, lo: b.P_Lo, hi: b.P_Hi }))}
              min={0.004} max={0.9} ticks={[0.01, 0.05, 0.15, 0.5, 0.9]} fmt={pct} tip={pct1} scale={Math.sqrt}
              label="Pass chance we gave, as a range per band, against how often a pass happened" oursName="How often a pass happened" baseName="Chance we gave"
            />
            <details><summary>Details</summary><p>Only clean fights count: no pit stop or safety car in the window. Each band holds about {bands[0].Pairs.toLocaleString("en-GB")} battles.</p></details>
          </div>
        )}
        <div className="panel claim">
          <h2>Strategy plans</h2>
          <p>The plans on each circuit page are what top-10 finishers really did, counted since 2018. They are a guide to what usually works, not a forecast of the next race.</p>
        </div>
      </div>
      {foot}
    </section>
  );
}
