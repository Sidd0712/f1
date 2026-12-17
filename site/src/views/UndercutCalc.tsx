import { useState } from "react";
import { undercutMargins, type Tyres } from "../strategy";
import { COLOR, NAME } from "./Lab";
import "./undercut.css";

type C = "S" | "M" | "H";
const ORDER: C[] = ["S", "M", "H"];
const LAPS = 5;
const s1 = (v: number) => `${Math.abs(v).toFixed(1)} s`;

/** the verdict in a sentence: how long the car ahead can wait before the undercut gets them */
export function verdict(m: number[]): string {
  const first = m.findIndex((v) => v > 0);
  if (first === 0) return "It works even if they react next lap.";
  if (first > 0) return `It works if they stay out ${first + 1} laps or more.`;
  return `It doesn't work within ${m.length} laps: you'd need fresher tyres or a smaller gap.`;
}

export function UndercutCalc({ t, place }: { t: Tyres; place: string }) {
  const have = ORDER.filter((c) => t.compounds[c]);
  const [on, setOn] = useState<C>(have.includes("M") ? "M" : have[0]);
  const [to, setTo] = useState<C>(have.includes("H") ? "H" : have[have.length - 1]);
  const max = Math.max(5, Math.round(t.compounds[on]?.maxAge ?? 30));
  const [age, setAge] = useState(Math.min(18, max));
  const [gap, setGap] = useState(1.5);
  const m = undercutMargins(t, { gap, on, age: Math.min(age, max), to, maxLaps: LAPS });
  const span = Math.max(1, ...m.map(Math.abs));

  return (
    <div className="panel uc">
      <div className="ph"><h2>Undercut calculator</h2><span className="meta">{place} tyre wear</span></div>
      <div className="uc-body">
        <div className="uc-in">
          <label>
            <span>Gap to the car ahead</span>
            <b>{gap.toFixed(1)} s</b>
            <input type="range" min={0.2} max={5} step={0.1} value={gap} onChange={(e) => setGap(+e.target.value)} aria-label="Gap to the car ahead, seconds" />
          </label>
          <label>
            <span>Both on {NAME[on]}s, this old</span>
            <b>{Math.min(age, max)} laps</b>
            <input type="range" min={1} max={max} step={1} value={Math.min(age, max)} onChange={(e) => setAge(+e.target.value)} aria-label="Tyre age, laps" />
          </label>
          <div className="uc-pick">
            <span>Now on</span>
            <Seg value={on} options={have} onChange={setOn} label="Current compound" />
          </div>
          <div className="uc-pick">
            <span>You fit</span>
            <Seg value={to} options={have} onChange={setTo} label="New compound" />
          </div>
        </div>
        <div className="uc-out">
          <p className="uc-v" aria-live="polite">{verdict(m)}</p>
          <p className="uc-h">If they stop</p>
          <ol className="uc-bars">
            {m.map((v, i) => (
              <li key={i} className={v > 0 ? "win" : "lose"}>
                <span className="uc-k">{i === 0 ? "Next lap" : `${i + 1} laps later`}</span>
                <span className="uc-track"><i style={{ width: `${(Math.abs(v) / span) * 50}%`, [v > 0 ? "left" : "right"]: "50%" } as React.CSSProperties} /></span>
                <b>{v > 0 ? `${s1(v)} ahead` : `${s1(v)} behind`}</b>
              </li>
            ))}
          </ol>
          <p className="uc-note">Same car pace for both, same pit loss for both. Afterwards they're on fresher tyres, so a narrow win may not last.</p>
        </div>
      </div>
    </div>
  );
}

function Seg({ value, options, onChange, label }: { value: C; options: C[]; onChange: (c: C) => void; label: string }) {
  return (
    <div className="uc-seg" role="radiogroup" aria-label={label}>
      {options.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} className={value === c ? "on" : ""} onClick={() => onChange(c)}>
          <i style={{ borderColor: COLOR[c] }} />{NAME[c]}
        </button>
      ))}
    </div>
  );
}
