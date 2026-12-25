import type { LapState } from "../data";
import type { Line } from "../components/Lines";
import { untimed } from "./story";

/** Seconds behind the leader at the end of each lap, by driver. Lapped cars keep counting: 95.2 is 95.2 seconds of track behind. */
export type GapSheet = { laps: number[]; back: Map<string, (number | null)[]>; pits: Map<string, Set<number>>; sc: Set<number> };

export function gapSheet(grid: string[], laps: Record<number, LapState>, last: number): GapSheet {
  const bad = untimed(grid, laps, last);
  const back = new Map(grid.map((c) => [c, Array(last + 1).fill(null) as (number | null)[]]));
  const pits = new Map(grid.map((c) => [c, new Set<number>()]));
  const sc = new Set<number>(), good: number[] = [];
  for (let n = 1; n <= last; n++) {
    const st = laps[n];
    if (!st) continue;
    if (st.sc) sc.add(n);
    if (bad.has(n)) continue;
    good.push(n);
    for (const c of st.cars) {
      if (c.out || !back.has(c.d)) continue;
      back.get(c.d)![n] = c.pos === 1 ? 0 : c.lead;
      if (c.pit) pits.get(c.d)!.add(n);
    }
  }
  return { laps: good, back, pits, sc };
}

/** a driver's gap to `ref` ("" is whoever leads): below zero is behind, above zero ahead */
export function gapTo(s: GapSheet, code: string, ref: string, lap: number): number | null {
  const a = s.back.get(code)?.[lap], b = ref ? s.back.get(ref)?.[lap] : 0;
  return a == null || b == null ? null : Math.round(1000 * (b - a)) / 1000 + 0;
}

export const signed = (v: number, d = 1) => (Math.abs(v) < 0.5 * 10 ** -d ? (0).toFixed(d) : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`);

/** An axis that fits the drivers on show without letting one long stop flatten the rest: laps under a stop's shadow may run off the bottom. */
export function gapAxis(lines: Line[]): { min: number; max: number; ticks: number[] } {
  const vs = lines.flatMap((l) => l.vals.filter((v): v is number => v != null)).sort((a, b) => a - b);
  if (!vs.length) return { min: -10, max: 0, ticks: [-10, 0] };
  const lo = Math.min(vs[Math.floor(vs.length * 0.01)], -1), hi = Math.max(vs[Math.ceil(vs.length * 0.99) - 1], 0);
  const step = [1, 2, 5, 10, 20, 30, 60, 120].find((s) => (hi - lo) / s <= 6) ?? 240;
  const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
  return { min, max, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step) };
}
