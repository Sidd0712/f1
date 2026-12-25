import type { CalendarEntry } from "../data";
import type { Pred } from "../model/podium";
import type { WeekendGrid } from "../weekend/state";
import { AT_RISK, TESTING, raceEnd } from "./calendar";
import type { Forecaster, Stage } from "./pace";

/** how much the call for a race rests on: last season's form, testing or practice pace, or this weekend's real grid */
export type Basis = Stage | "grid" | "done";
export type RaceCall = { race: CalendarEntry; basis: Basis; atRisk: boolean; preds: Pred[]; top: Pred[]; mobility: number | null; /** before softening, for the title odds */ raw?: Pred[] };

export function basisFor(c: CalendarEntry, grid: WeekendGrid | null | undefined, now: Date, stage: Stage = "form"): Basis {
  if ((raceEnd(c) ?? Infinity) <= now.getTime()) return "done";
  if (grid && grid.year === c.year && grid.round === c.round && grid.grid.length) return "grid";
  return stage;
}

export function raceCall(fc: Forecaster, c: CalendarEntry, grid: WeekendGrid | null | undefined, now: Date): RaceCall {
  const basis = basisFor(c, grid, now, fc.stage);
  const model = basis === "grid" ? fc.base : fc.model;
  const entries = basis === "grid" ? grid!.grid : fc.grid;
  const mobility = model.mobility(c.circuit, c.location);
  const order = [...entries].sort((a, b) => a.grid - b.grid);
  const preds = model.predict(order, mobility);
  const raw = basis === "grid" ? preds : fc.given.predict(order, mobility);
  return { race: c, basis, raw, atRisk: (AT_RISK[c.year] ?? []).includes(c.circuitId ?? ""), preds, top: [...preds].sort((a, b) => b.p - a.p).slice(0, 3), mobility };
}

export function seasonCalls(fc: (c: CalendarEntry) => Forecaster, calendar: CalendarEntry[], year: number, grid: WeekendGrid | null | undefined, now: Date): RaceCall[] {
  return calendar.filter((c) => c.year === year).sort((a, b) => a.round - b.round).map((c) => raceCall(fc(c), c, grid, now));
}

/** expected podiums over the races still to run: the sum of each race's podium chance */
/** 5th and 95th percentile of a count of independent events with these chances (Poisson-binomial) */
export function countRange(ps: number[], lo = 0.05, hi = 0.95): [number, number] {
  let dist = [1];
  for (const p of ps) {
    const next = new Array(dist.length + 1).fill(0);
    dist.forEach((v, k) => { next[k] += v * (1 - p); next[k + 1] += v * p; });
    dist = next;
  }
  let acc = 0, a = 0, b = dist.length - 1;
  for (let k = 0; k < dist.length; k++) { acc += dist[k]; if (acc >= lo) { a = k; break; } }
  acc = 0;
  for (let k = 0; k < dist.length; k++) { acc += dist[k]; if (acc >= hi) { b = k; break; } }
  return [a, b];
}

export function expectedPodiums(calls: RaceCall[]): { driver: string; team: string; podiums: number; range: [number, number] }[] {
  const by = new Map<string, { driver: string; team: string; podiums: number; ps: number[] }>();
  for (const c of calls) {
    if (c.basis === "done") continue;
    for (const p of c.preds) {
      const t = by.get(p.driver) ?? { driver: p.driver, team: p.team, podiums: 0, ps: [] };
      t.podiums += p.p;
      t.ps.push(p.p);
      by.set(p.driver, t);
    }
  }
  return [...by.values()].map(({ ps, ...t }) => ({ ...t, range: countRange(ps) })).sort((a, b) => b.podiums - a.podiums);
}

/** the season the 2027 page is about: the first one with a race still to run */
export function aheadYear(calendar: CalendarEntry[], now: Date): number | null {
  const left = calendar.filter((c) => (raceEnd(c) ?? -Infinity) > now.getTime()).map((c) => c.year);
  return left.length ? Math.min(...left) : null;
}

export type Phase = { kind: "before"; days: number; from: string; place: string } | { kind: "testing" | "after"; from: string; place: string } | { kind: "none" };

export function testingPhase(year: number, now: Date): Phase {
  const t = TESTING[year];
  if (!t) return { kind: "none" };
  const from = Date.parse(t.from), to = Date.parse(t.to) + 864e5;
  if (now.getTime() < from) return { kind: "before", days: Math.ceil((from - now.getTime()) / 864e5), from: t.from, place: t.place };
  return { kind: now.getTime() < to ? "testing" : "after", from: t.from, place: t.place };
}
