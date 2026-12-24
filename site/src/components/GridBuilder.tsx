import { shortTeam } from "../names";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { Entry, PodiumModel } from "../model/podium";
import { teamSprite } from "./sprites";
import { ChanceSplit } from "./Chance";
import "./grid.css";

type Colors = Record<string, { color: string; accent: string }>;
const GREY = { color: "#888888", accent: "#444444" };

// The plate is a top-down render of a 22-slot grid. World metres: x -6..186 left to right, y +22 (pit wall side) .. -14 (grass).
// P1's box front sits at x 172 on the upper lane; each slot is 8 m further back, lanes alternate 4 m either side of the centre line.
const W = 192, H = 36;
const fx = (i: number) => 172 - 8 * i;
const fy = (i: number) => (i % 2 ? -4 : 4);
const SLOT_W = 15.2, SLOT_H = 4.4; // button covers the chip and the car
const slotStyle = (i: number) => ({ left: `${((fx(i) + 0.6 - SLOT_W + 6) / W) * 100}%`, top: `${((22 - fy(i) - SLOT_H / 2) / H) * 100}%` });
const pct = (v: number) => `${Math.round(v * 100)}%`;
const pts = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v) < 1 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))}`;

type Props = {
  model: PodiumModel; entries: Entry[]; colors: Colors; mobility: number | null; children?: ReactNode;
  /** look-only: tapping a car explains it but nothing moves */
  readOnly?: boolean;
  /** controlled order, for pages that keep or preset the grid themselves */
  value?: Entry[]; onChange?: (order: Entry[]) => void; note?: string;
};

/** true while a media query matches; false where matchMedia is missing (tests, old browsers) */
export function useMedia(q: string): boolean {
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener?.("change", f);
    return () => m.removeEventListener?.("change", f);
  }, [q]);
  return on;
}

export function GridBuilder({ model, entries, colors, mobility, children, readOnly = false, value, onChange, note: outerNote }: Props) {
  const start = useMemo(() => [...entries].sort((a, b) => a.grid - b.grid), [entries]);
  const [own, setOwn] = useState(start);
  const order = value ?? own;
  const setOrder = (next: Entry[]) => (onChange ? onChange(next) : setOwn(next));
  const [sel, setSel] = useState<number | null>(null);
  const [ownNote, setNote] = useState(readOnly ? "Tap any car to see why it's on that number." : "Tap a car, then another, to swap their slots.");
  const note = outerNote ?? ownNote;
  const [focus, setFocus] = useState(0);
  const phone = useMedia("(max-width: 640px)");
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (!sheet) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [sheet]);
  const placed = useMemo(() => order.map((e, i) => ({ ...e, grid: i + 1, gap: null })), [order]);
  const preds = useMemo(() => model.predict(placed, mobility), [model, placed, mobility]);
  const factors = useMemo(() => model.explain(placed, focus, mobility), [model, placed, focus, mobility]);
  const base = useMemo(() => model.explainBase(placed, focus, mobility), [model, placed, focus, mobility]);
  const top = Math.max(...factors.map((f) => Math.abs(f.pts)), 1e-9);
  const fd = placed[focus];
  const fp = preds[focus];
  const fc = colors[fd.driver] ?? GREY;
  const total = preds.reduce((a, p) => a + p.p, 0);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; l: number; moved: boolean } | null>(null);

  // open on the front of the grid
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    const toFront = () => { s.scrollLeft = s.scrollWidth; };
    toFront();
    const img = s.querySelector("img");
    img?.addEventListener("load", toFront);
    return () => img?.removeEventListener("load", toFront);
  }, []);

  const tap = (i: number) => {
    if (drag.current?.moved) return;
    setFocus(i);
    if (readOnly) { if (phone) setSheet(true); return; }
    if (sel === null) return setSel(i);
    if (sel !== i) {
      const next = [...order];
      [next[sel], next[i]] = [next[i], next[sel]];
      const moved = next[i].driver;
      const after = model.predict(next.map((e, k) => ({ ...e, grid: k + 1, gap: null })), mobility);
      setOrder(next);
      setNote(`${moved} to P${i + 1}: podium chance now ${pct(after[i].p)}. Everyone else rebalances so the field still adds up to 3.`);
    }
    setSel(null);
  };

  const whyBody = (
    <>
          <h3>Why {fd.driver} is on {pct(fp.p)}</h3>
          <p className="whyline">{model.why(placed, focus, mobility)}</p>
          <ul>
            <li className="sum"><span className="fl">An average car in this field</span><span /><b>{pct(base)}</b></li>
            {factors.map((f) => (
              <li key={f.key}>
                <span className="fl">{f.detail}</span>
                <span className="fb"><i className={f.pts >= 0 ? "up" : "dn"} style={{ width: `${(Math.abs(f.pts) / top) * 50}%` }} /></span>
                <b className={f.pts >= 0 ? "up" : "dn"}>{pts(f.pts)}</b>
              </li>
            ))}
            <li className="sum end"><span className="fl">Podium chance</span><span /><b>{pct(fp.p)}</b></li>
          </ul>
          <p className="legend">Start from an average car in this field, then add what each factor is worth, in percentage points. The steps add up to {fd.driver}'s {pct(fp.p)}.</p>
            </>
  );

  return (
    <div className="gbw">
      {phone ? (
        <div className="vgrid-w">
          <ol className="vgrid" aria-label="Starting grid">
            {order.slice(0, 22).map((e, i) => {
              const c = colors[e.driver] ?? GREY;
              const p = preds[i];
              return (
                <motion.li key={e.driver} layout transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} className={i % 2 ? "r" : "l"} style={{ gridRow: Math.floor(i / 2) + 1 }}>
                  <button
                    className={`vslot${sel === i ? " sel" : ""}${focus === i ? " focus" : ""}`}
                    data-code={e.driver}
                    aria-pressed={readOnly ? undefined : sel === i}
                    aria-label={`P${i + 1} ${e.driver}, podium chance ${pct(p.p)}, usual from P${i + 1} ${pct(p.baseline)}`}
                    onClick={() => tap(i)}
                  >
                    <i style={{ background: c.color }} />
                    <span className="vt"><b>{e.driver}</b><small>P{i + 1} · {shortTeam(e.team)}</small></span>
                    <span className="vp">{pct(p.p)}</span>
                  </button>
                </motion.li>
              );
            })}
          </ol>
          {!readOnly && <button className="vwhy" onClick={() => setSheet(true)}>Why {fd.driver} is on {pct(fp.p)}</button>}
          <p className="vnote">{readOnly ? "P1 at the top, like the TV graphic. Tap a car to see why it's on that number." : "Tap a car, then another, to swap them."}</p>
        </div>
      ) : (
      <div className="gview">
        <div
          className="stage"
          ref={stage}
          onPointerDown={(e) => { if (e.pointerType === "mouse") drag.current = { x: e.clientX, l: e.currentTarget.scrollLeft, moved: false }; }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            if (Math.abs(e.clientX - d.x) > 6) d.moved = true;
            if (d.moved) e.currentTarget.scrollLeft = d.l - (e.clientX - d.x);
          }}
          onPointerUp={() => setTimeout(() => (drag.current = null))}
          onPointerLeave={() => (drag.current = null)}
        >
          <div className="plate" role="list" aria-label="Starting grid">
            <img src={`${import.meta.env.BASE_URL}img/grid/plate-5760.webp`} srcSet={[5760, 8320].map((w) => `${import.meta.env.BASE_URL}img/grid/plate-${w}.webp ${w}w`).join(", ")} sizes="min(416vh, 4160px)" alt="" draggable={false} />
            {order.slice(0, 22).map((e, i) => {
              const c = colors[e.driver] ?? GREY;
              const p = preds[i];
              return (
                <motion.div role="listitem" key={e.driver} className="cell" layout transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} style={slotStyle(i)}>
                  <button
                    className={`slot${sel === i ? " sel" : ""}${focus === i ? " focus" : ""}`}
                    data-code={e.driver}
                    aria-pressed={readOnly ? undefined : sel === i}
                    aria-label={`P${i + 1} ${e.driver}, podium chance ${pct(p.p)}, usual from P${i + 1} ${pct(p.baseline)}`}
                    onClick={() => tap(i)}
                    onKeyDown={(ev) => ev.key === "Escape" && setSel(null)}
                  >
                    <span className="chip"><i style={{ background: c.color }} /><b>{e.driver}</b><span>{pct(p.p)}</span></span>
                    <img className="car" src={teamSprite(e.team)} alt="" draggable={false} />
                  </button>
                </motion.div>
              );
            })}
          </div>
        </div>
        <div className="detail glass" aria-live="polite">
          <div className="who">
            <span className="ring" style={{ ["--tc" as string]: fc.color }}>{fd.driver}</span>
            <span className="nm"><b>{model.displayName(fd.driver)}</b><small>P{focus + 1} · {fd.team}</small></span>
          </div>
          <ChanceSplit p={fp.p} baseline={fp.baseline} grid={focus + 1} />
        </div>
        <p className="hint">Drag or scroll sideways for the back of the grid</p>
      </div>
      )}
      {phone && sheet && createPortal(
        <div className="sheet-w" onClick={() => setSheet(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label={`Why ${fd.driver}`} onClick={(ev) => ev.stopPropagation()}>
            <span className="grab" aria-hidden="true" />
            <div className="sheet-h">
              <div className="who">
                <span className="ring" style={{ ["--tc" as string]: fc.color }}>{fd.driver}</span>
                <span className="nm"><b>{model.displayName(fd.driver)}</b><small>P{focus + 1} · {fd.team}</small></span>
              </div>
              <button className="ghost" onClick={() => setSheet(false)} autoFocus>Done</button>
            </div>
            <div className="glass flat"><ChanceSplit p={fp.p} baseline={fp.baseline} grid={focus + 1} /></div>
            <section className="why">{whyBody}</section>
          </div>
        </div>,
        document.body,
      )}

      <div className="whatif">
        <div className="wi-a">
          <div className="ph">
            <h2>{readOnly ? "Read the grid" : "Your what-if"}</h2>
            {!readOnly && <button className="ghost" onClick={() => { setOrder(start); setSel(null); setFocus(0); setNote("Back to the starting grid."); }}>Reset grid</button>}
          </div>
          <p className="note">{note}</p>
          <div className="total"><span>Field total</span><b>{total.toFixed(2)} podium places</b></div>
          <p className="legend">The number by each car is our podium chance. Tap any car to see why.</p>
        </div>
        {!phone && <section className="why" aria-label={`Why ${fd.driver}`}>{whyBody}</section>}
        {children}
      </div>
    </div>
  );
}
