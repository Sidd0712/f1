import { useMemo, useState } from "react";
import type { LapState, RaceMeta } from "../data";
import { Lines } from "../components/Lines";
import { gapAxis, gapSheet, gapTo, signed } from "../replay/gaps";
import { mineKind, useMine } from "../mine";

/** Every gap on every lap: a chart against any driver, and the full sheet for people who want the numbers. */
export function GapSheetView({ meta, laps, order, on, toggle, name, dash }: {
  meta: RaceMeta; laps: Record<number, LapState>; /** drivers in finishing order */ order: string[]; on: Set<string>; toggle: (code: string) => void; name: (c: string) => string; dash: Set<string>;
}) {
  const [ref, setRef] = useState("");
  const [open, setOpen] = useState(false);
  const mine = useMine();
  const s = useMemo(() => gapSheet(meta.grid, laps, meta.laps), [meta, laps]);
  const by = useMemo(() => new Map(meta.drivers.map((d) => [d.code, d])), [meta]);
  const color = (c: string) => by.get(c)?.color ?? "#888888";
  const lit = order.filter((c) => on.has(c) || c === ref);
  const lines = lit.map((c) => ({ code: c, name: name(c), color: color(c), dash: dash.has(c), marks: [...(s.pits.get(c) ?? [])], vals: Array.from({ length: meta.laps + 1 }, (_, n) => gapTo(s, c, ref, n)) }));
  const axis = gapAxis(lines);
  const bands = [...s.sc].sort((a, b) => a - b).reduce<[number, number][]>((r, n) => { const l = r[r.length - 1]; if (l && l[1] === n - 1) l[1] = n; else r.push([n, n]); return r; }, []);
  const against = ref ? name(ref) : "the leader";
  return (
    <>
      <div className="gp-ctl">
        <label>Seconds to <span className="dr-year"><select aria-label="Measure gaps against" value={ref} onChange={(e) => setRef(e.target.value)}>
          <option value="">the leader</option>
          {order.map((c) => <option key={c} value={c}>{name(c)}</option>)}
        </select></span></label>
      </div>
      <div className="rs-chart">
        <Lines lines={lines} on={new Set(lit)} onToggle={(c) => c !== ref && toggle(c)} min={axis.min} max={axis.max} ticks={axis.ticks} fmt={(v) => signed(v, Number.isInteger(v) ? 0 : 1)} left={42}
          step={(i) => (i ? `Lap ${i}${s.sc.has(i) ? " · safety car" : ""}` : "Start")} xTick={(i) => (i && i % 10 === 0 ? String(i) : null)} bands={bands} height={(w) => (w < 560 ? 340 : 420)} readout={8}
          label={`Seconds to ${against} at the end of every lap, for ${lit.map(name).join(", ")}. Use the arrow keys to read it lap by lap.`} />
      </div>
      <div className="gp-pick" role="group" aria-label="Drivers on the chart">
        {order.map((c) => <button key={c} aria-pressed={lit.includes(c)} aria-label={name(c)} className={lit.includes(c) ? "on" : ""} disabled={c === ref} style={{ ["--tc" as string]: color(c) }} onClick={() => toggle(c)}><i />{c}</button>)}
      </div>
      <button className="gp-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide the lap sheet" : "Every driver, every lap"}</button>
      {open && (
        <div className="gp-sheet" tabIndex={0} role="region" aria-label={`Gaps to ${against}, every lap`}>
          <table>
            <thead><tr><th scope="col">Lap</th>{order.map((c) => <th key={c} scope="col" className={mineKind(mine, c, by.get(c)?.team) === "driver" ? "is-mine" : undefined} style={{ ["--tc" as string]: color(c) }}><i />{c}</th>)}</tr></thead>
            <tbody>
              {s.laps.map((n) => (
                <tr key={n} className={s.sc.has(n) ? "gp-sc" : undefined}>
                  <th scope="row">{n}</th>
                  {order.map((c) => {
                    const v = gapTo(s, c, ref, n), pit = s.pits.get(c)?.has(n);
                    const cls = [v === 0 && "zero", pit && "pit"].filter(Boolean).join(" ");
                    return <td key={c} className={cls || undefined} title={pit ? "Pit stop" : undefined}>{v == null ? "" : v === 0 ? (ref ? "0.0" : "Leader") : ref ? signed(v) : Math.abs(v).toFixed(1)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
