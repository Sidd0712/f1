import { useState, type ReactNode } from "react";
import type { BattleCard, Tally } from "../data";
import "./battles.css";

const TYRE: Record<string, string> = { S: "var(--soft)", M: "var(--med)", H: "var(--hard)", I: "var(--inter)", W: "var(--wet)" };
const pct = (v: number) => `${Math.round(v * 100)}%`;
const key = (c: BattleCard) => `${c.c}-${c.a}`;

function load(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function save(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* private mode */ }
}

export function passWord(p: number) {
  return p < 0.15 ? "Unlikely" : p < 0.4 ? "Possible" : p < 0.6 ? "Even" : "Likely";
}

export function headline(c: BattleCard) {
  if (c.kind === "paused") return "Forecast paused";
  if (c.kind === "pass") return `Pass: ${passWord(c.p!)} (~${Math.round(c.p! * 20) * 5}%)`;
  if (c.at) return `Gets within 1 s by ~L${c.at}`;
  return c.p! >= 0.25 ? "Outside chance of 1 s" : "Not catching yet";
}

export function subline(c: BattleCard, lap: number) {
  if (c.kind === "paused") return "Safety Car";
  if (c.kind === "pass") return `in 5 laps · ${c.closing ? "closing" : "gap steady"}`;
  return `${pct(c.p!)} chance by L${lap + 3}`;
}

function why(c: BattleCard) {
  if (c.kind === "pass") return `How often 2026 cars this close, ${c.closing ? "and closing" : "not closing"}, got by within 5 laps. A rough guide from a small table.`;
  const r = c.rate ?? 0, a = c.aged;
  const tyres = a == null ? "" : a === 0 ? " Tyres the same age." : ` Tyres ${Math.abs(a)} lap${Math.abs(a) === 1 ? "" : "s"} ${a > 0 ? "fresher" : "older"}.`;
  return `${c.c} ${Math.abs(r).toFixed(2)} s/lap ${r >= 0 ? "quicker" : "slower"} over the last 3 laps.${tyres}`;
}

function Spark({ v }: { v: number[] }) {
  if (v.length < 2) return null;
  const lo = Math.min(...v), span = Math.max(...v) - lo || 1;
  return (
    <svg width="64" height="18" viewBox="0 0 64 18" aria-hidden="true">
      <polyline points={v.map((g, i) => `${2 + (i * 60) / (v.length - 1)},${(2 + (14 * (g - lo)) / span).toFixed(1)}`).join(" ")} fill="none" stroke="var(--dim)" strokeWidth="1.5" />
    </svg>
  );
}

function Card({ c, lap, stale, colors, open, pinned, onOpen, onPin }: {
  c: BattleCard; lap: number; stale: boolean; colors: Record<string, string>; open: boolean; pinned: boolean; onOpen: () => void; onPin: () => void;
}) {
  const edge = c.kind === "pass" ? "var(--amber)" : c.kind === "catch" && (c.at || c.p! >= 0.25) ? "var(--ink)" : "var(--line)";
  const head = headline(c);
  return (
    <div className={`bc ${c.kind}`} style={{ borderLeftColor: edge }}>
      <div className="bc-row">
        <button className="bc-main" aria-expanded={open} aria-label={`P${c.pc} ${c.c} chasing P${c.pa} ${c.a}, ${head}`} onClick={onOpen}>
          <span className="bc-top">
            <span className="bc-pair"><small>P{c.pc}</small> <b style={{ color: colors[c.c] }}>{c.c}</b> <i>→</i> <small>P{c.pa}</small> <b style={{ color: colors[c.a] }}>{c.a}</b></span>
            <span className="bc-gap">{c.gap.toFixed(1)}s</span>
          </span>
          <span className="bc-head">{head}</span>
          <span className="bc-sub">
            <span>{subline(c, lap)}</span>
            {c.tyres && <span className="bc-tyres">{c.tyres.map(([cmp, age], i) => (
              <span key={i}>{i ? " vs " : ""}<em style={{ background: TYRE[cmp ?? ""] ?? "var(--dim)" }} />{cmp}{age ?? ""}</span>
            ))}</span>}
            {c.hist && <Spark v={c.hist} />}
            {stale && <span className="bc-asof">as of L{lap}</span>}
          </span>
          {c.last && c.kind !== "paused" && (
            <span className="bc-last">L{c.last.lap} said {pct(c.last.p)} {(c.last.kind ?? c.kind) === "pass" ? "pass within 5 laps" : `within 1 s by L${c.last.lap + 3}`} · {c.last.hit ? "happened ✓" : "didn’t ✕"}</span>
          )}
        </button>
        <button className="bc-pin" aria-pressed={pinned} aria-label={`${pinned ? "Unpin" : "Pin"} ${c.c} and ${c.a}`} onClick={onPin}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill={pinned ? "var(--amber)" : "none"} stroke={pinned ? "var(--amber)" : "var(--dim)"} strokeWidth="1.6" strokeLinejoin="round" /></svg>
        </button>
      </div>
      {open && (
        <div className="bc-more">
          {c.kind !== "paused" && c.odds && (
            <>
              <div className="bc-label">{c.kind === "pass" ? "Chance of a pass" : "Chance of being within 1 s, by lap"}</div>
              {c.odds.map((p, i) => (
                <div className="bc-bar" key={i}>
                  <span>{c.kind === "pass" ? "5 laps" : `L${lap + 1 + i}`}</span>
                  <div><div style={{ width: pct(p), background: edge }} /></div>
                  <span>{c.kind === "pass" ? `~${Math.round(p * 20) * 5}%` : pct(p)}</span>
                </div>
              ))}
            </>
          )}
          {c.hist && (
            <>
              <div className="bc-label">Gap each lap</div>
              <div className="bc-grid">{c.hist.map((g, i) => <div key={i}><small>L{lap - c.hist!.length + 1 + i}</small>{g.toFixed(1)}</div>)}</div>
            </>
          )}
          <p>{c.kind === "paused" ? "Gaps bunch up behind the Safety Car, so forecasts restart after 5 green laps." : why(c)}</p>
        </div>
      )}
    </div>
  );
}

export function BattleCards({ cards, tally, paused, lap, stale, colors, fallback }: {
  cards: BattleCard[]; tally?: Tally; paused?: boolean; lap: number; stale: number; colors: Record<string, string>; fallback: ReactNode;
}) {
  const [old, setOld] = useState(() => load("battleOld") !== "0");
  const [pins, setPins] = useState<string[]>(() => { try { return JSON.parse(load("battlePins") ?? "[]"); } catch { return []; } });
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const flip = () => { save("battleOld", old ? "0" : "1"); setOld(!old); };
  const pin = (k: string) => { const p = pins.includes(k) ? pins.filter((x) => x !== k) : [...pins, k]; save("battlePins", JSON.stringify(p)); setPins(p); };
  const sorted = [...cards.filter((c) => pins.includes(key(c))), ...cards.filter((c) => !pins.includes(key(c)))];
  const shown = more ? sorted : sorted.slice(0, 3);
  const t = tally ?? { hi: [0, 0], lo: [0, 0] };
  const switchRow = (
    <div className="bc-switch">
      <span>Catch forecast: <b>{old ? "old trend line" : "lap-by-lap model"}</b></span>
      <button className="ghost" aria-pressed={old} onClick={flip}>{old ? "Use lap-by-lap model" : "Switch to old"}</button>
    </div>
  );
  const scBanner = <div className="bc-sc" role="status"><b>Safety Car – forecasts paused</b><span>Back after 5 green laps. Open calls are voided, not counted as misses.</span></div>;
  if (old) return <>{paused ? scBanner : fallback}{switchRow}</>;
  return (
    <div className="bcs">
      <div className="bc-head-row"><span>{cards.length} close pairs</span></div>
      <p className="bc-tally">{t.hi[1] + t.lo[1] ? <>Today's calls: <b>50%+ chances happened {t.hi[0]} of {t.hi[1]}</b> · under 50%: {t.lo[0]} of {t.lo[1]}</> : "Today's calls: none settled yet"}</p>
      {paused && scBanner}
      {cards.length ? shown.map((c) => (
        <Card key={key(c)} c={c} lap={lap} stale={stale >= 3} colors={colors} open={open === key(c)} pinned={pins.includes(key(c))}
          onOpen={() => setOpen(open === key(c) ? null : key(c))} onPin={() => pin(key(c))} />
      )) : <p className="empty">No car is within 4 s of the one ahead with a clean run of laps right now.</p>}
      {cards.length > 3 && <button className="bc-moreBtn" onClick={() => setMore(!more)}>{more ? "Show fewer" : `+${cards.length - 3} more`}</button>}
      {switchRow}
    </div>
  );
}
