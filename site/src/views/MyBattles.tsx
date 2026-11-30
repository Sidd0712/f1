import { useState } from "react";
import type { BattleCard, Driver, LapState } from "../data";
import { headline } from "./BattleCards";
import "./battles.css";

type Laps = Record<number, LapState>;

function load(): string[] {
  try { return JSON.parse(localStorage.getItem("myBattles") ?? "[]"); } catch { return []; }
}
function save(v: string[]) {
  try { localStorage.setItem("myBattles", JSON.stringify(v)); } catch { /* private mode */ }
}

export function pairView(laps: Laps, lap: number, c: string, a: string, total = Infinity) {
  const at = (n: number) => {
    const cars = laps[n]?.cars ?? [];
    const x = cars.find((k) => k.d === c), y = cars.find((k) => k.d === a);
    return x && y && x.lead != null && y.lead != null && !x.out && !y.out ? { gap: x.lead - y.lead, x, y } : null;
  };
  const now = at(lap);
  if (!now) return null;
  const hist: number[] = [];
  for (let n = lap - 5; n <= lap; n++) { const g = at(n); if (g) hist.push(g.gap); }
  const rate = hist.length >= 4 ? (hist[hist.length - 4] - now.gap) / 3 : null;
  const within1 = now.gap > 1 && rate && rate >= 0.05 ? lap + Math.ceil((now.gap - 1) / rate) : null;
  return { gap: now.gap, rate, within1, runsOut: within1 != null && within1 > total, hist, pc: now.x.pos, pa: now.y.pos };
}

function Pair({ c, a, laps, lap, total, colors, card, onRemove }: {
  c: string; a: string; laps: Laps; lap: number; total: number; colors: Record<string, string>; card?: BattleCard; onRemove: () => void;
}) {
  const v = pairView(laps, lap, c, a, total);
  const line = !v ? "No gap right now (out, lapped or not started)"
    : v.gap < 0 ? `${c} is ahead`
    : v.gap <= 1 ? "Within 1 s now"
    : v.runsOut ? "Race runs out first"
    : v.within1 ? `Within 1 s by ~L${v.within1} at this rate`
    : "Not closing";
  return (
    <div className="bc mine">
      <div className="bc-row">
        <div className="bc-main">
          <span className="bc-top">
            <span className="bc-pair"><small>P{v?.pc ?? "–"}</small> <b style={{ color: colors[c] }}>{c}</b> <i>→</i> <small>P{v?.pa ?? "–"}</small> <b style={{ color: colors[a] }}>{a}</b></span>
            {v && <span className="bc-gap">{Math.abs(v.gap).toFixed(1)}s</span>}
          </span>
          <span className="bc-head">{card ? headline(card) : line}</span>
          {v && <span className="bc-sub">
            {v.rate != null && <span>{Math.abs(v.rate).toFixed(2)} s/lap {v.rate >= 0 ? "closing" : "dropping back"}</span>}
            <span>{v.hist.map((g) => g.toFixed(1)).join(" › ")}</span>
          </span>}
        </div>
        <button className="bc-pin" aria-label={`Remove ${c} and ${a}`} onClick={onRemove}>✕</button>
      </div>
    </div>
  );
}

export function MyBattles({ laps, lap, total, drivers, colors, cards }: {
  laps: Laps; lap: number; total: number; drivers: Driver[]; colors: Record<string, string>; cards: BattleCard[];
}) {
  const [mine, setMine] = useState<string[]>(load);
  const [c, setC] = useState("");
  const [a, setA] = useState("");
  const set = (v: string[]) => { save(v); setMine(v); };
  const add = () => { const k = `${c}-${a}`; if (c && a && c !== a && !mine.includes(k)) set([...mine, k]); setC(""); setA(""); };
  const pick = (label: string, v: string, on: (x: string) => void) => (
    <select aria-label={label} value={v} onChange={(e) => on(e.target.value)}>
      <option value="">{label}</option>
      {drivers.map((d) => <option key={d.code} value={d.code}>{d.code}</option>)}
    </select>
  );
  return (
    <div className="mybs">
      {mine.map((k) => {
        const [x, y] = k.split("-");
        return <Pair key={k} c={x} a={y} laps={laps} lap={lap} total={total} colors={colors} card={cards.find((q) => q.c === x && q.a === y)} onRemove={() => set(mine.filter((m) => m !== k))} />;
      })}
      <div className="my-add">
        {pick("Chaser", c, setC)}<span>→</span>{pick("Car ahead", a, setA)}
        <button className="ghost" disabled={!c || !a || c === a} onClick={add}>Pin battle</button>
      </div>
    </div>
  );
}
