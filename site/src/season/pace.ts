import type { CalendarEntry, PodiumBundle } from "../data";
import { PodiumModel, type Entry } from "../model/podium";

/**
 * One team's pace from testing or practice. best, long and gap are % slower than the quickest team (gap = half each).
 * Fuel-corrected testing (method "fuel", site_export/testing.py) adds seconds a lap, a ± (sd, in % for gap and in s for
 * longSd), how many long runs there were, and laps per day.
 */
export type TeamPace = {
  team: string; best: number; long: number | null; gap: number; laps: number; runLaps: number;
  sd?: number; oneLapS?: number; longS?: number | null; longSd?: number | null; longRuns?: number; daily?: number[]; drivers?: string[];
};
export type TestDay = { key: number; label: string; date: string };
export type ExampleRun = { driver: string; team: string; session: string; compound: string; raw: number[]; corrected: number[]; lapsOfFuel: number };
export type PaceBlock = {
  sessions: string[]; teams: TeamPace[];
  method?: "fuel"; days?: TestDay[]; fuelPerLap?: number; compound?: Record<string, number>; wear?: Record<string, number>; longRuns?: number; example?: ExampleRun | null;
};
export type SeasonOrder = { year: number; races: number; teams: { team: string; gap: number }[] };
export type PaceCheck = { teams: number; testing: { rank: number | null; mae: number }; prior?: { year: number; rank: number | null; mae: number } };
/** last winter's testing next to how that season went */
export type LastTesting = { year: number; testing: PaceBlock; season: SeasonOrder | null; prior: SeasonOrder | null; check: PaceCheck | null };
export type Pace = { year: number; testing: PaceBlock | null; weekend: (PaceBlock & { year: number; round: number; race: string }) | null; last?: LastTesting | null };

/** what a race's call rests on */
export type Stage = "form" | "testing" | "practice";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * How far to move each team's qualifying gap toward the measured pace: more laps, more trust, capped because
 * testing hides fuel loads and engine modes and practice runs are short.
 */
export function paceWeight(block: PaceBlock, stage: Exclude<Stage, "form">): number {
  if (!block.teams.length) return 0;
  const laps = block.teams.reduce((a, t) => a + t.laps, 0) / block.teams.length;
  return stage === "testing" ? 0.5 * (laps / (laps + 300)) : 0.6 * (laps / (laps + 150));
}

/** how far a team's pace can move from last season's in a year without a big rule change, in % of a lap */
export const FORM_SD = 0.5;
/** what lap times can't show (fuel loads, engine modes), in % of a lap: testing hides more than practice */
const HIDDEN_SD = { testing: 0.3, practice: 0.25 } as const;
const MAX_W = { testing: 0.75, practice: 0.8 } as const;

/**
 * Per team, how far to move its form toward the measured gap: a precision-weighted blend of last season's form
 * (FORM_SD) and the measurement (its own ± plus what lap times hide), so a team with few long runs moves less.
 * Blocks without a ± fall back to one weight for everyone.
 */
export function teamWeights(block: PaceBlock, stage: Exclude<Stage, "form">): Map<string, number> {
  const flat = paceWeight(block, stage);
  return new Map(block.teams.map((t) => {
    if (t.sd == null) return [t.team, flat];
    const noise = t.sd ** 2 + HIDDEN_SD[stage] ** 2;
    return [t.team, MAX_W[stage] * (FORM_SD ** 2 / (FORM_SD ** 2 + noise))];
  }));
}

/**
 * How unsure the season should stay about each team once testing is in, as a share of the before-testing spread:
 * the standard deviation left after combining last season's form with the measurement.
 */
export function teamDoubt(block: PaceBlock | null | undefined, stage: Exclude<Stage, "form"> = "testing"): Record<string, number> | undefined {
  if (!block || !block.teams.some((t) => t.sd != null)) return undefined;
  return Object.fromEntries(block.teams.filter((t) => t.sd != null).map((t) => {
    const post = 1 / Math.sqrt(1 / FORM_SD ** 2 + 1 / (t.sd! ** 2 + HIDDEN_SD[stage] ** 2));
    return [t.team, post / FORM_SD];
  }));
}

const wOf = (w: number | Map<string, number>, team: string) => (typeof w === "number" ? w : w.get(team) ?? 0);

/**
 * Blend measured pace into the bundle's team form. TeamQuali (average % off pole) moves toward the measured gap by w;
 * TeamPace (race results) moves along last season's line between the two, so a team that finds a second in testing
 * also gets the race results teams that quick usually get.
 */
export function blendBundle(b: PodiumBundle, block: PaceBlock, w: number | Map<string, number>): PodiumBundle {
  const by = new Map(block.teams.map((t) => [t.team, t]));
  const pts = b.teams.map((t) => [num(t.TeamQuali), num(t.TeamPace)]).filter((p): p is [number, number] => p[0] !== null && p[1] !== null);
  const mx = pts.reduce((a, p) => a + p[0], 0) / Math.max(pts.length, 1);
  const my = pts.reduce((a, p) => a + p[1], 0) / Math.max(pts.length, 1);
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  const slope = sxx > 0 ? pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx : 0;
  const teams = b.teams.map((t) => {
    const m = by.get(t.TeamKey as string);
    const q = num(t.TeamQuali);
    if (!m || q === null) return t;
    const wt = wOf(w, m.team);
    const q2 = (1 - wt) * q + wt * m.gap;
    const p = num(t.TeamPace);
    return { ...t, TeamQuali: q2, TeamPace: p === null ? p : Math.max(0, p + slope * (q2 - q)) };
  });
  return { ...b, teams };
}

/** projected grid that leans toward the measured pace order by w; teammates keep last season's order */
export function pacedGrid(base: Entry[], block: PaceBlock, w: number | Map<string, number>): Entry[] {
  const rank = new Map(block.teams.map((t, i) => [t.team, i]));
  const seen = new Map<string, number>();
  const scored = [...base].sort((a, b) => a.grid - b.grid).map((e) => {
    const k = seen.get(e.team) ?? 0;
    seen.set(e.team, k + 1);
    const r = rank.get(e.team);
    const slot = r === undefined ? e.grid : 2 * r + 1 + k;
    const wt = wOf(w, e.team);
    return { e, s: (1 - wt) * e.grid + wt * slot };
  });
  return scored.sort((a, b) => a.s - b.s || a.e.grid - b.e.grid).map(({ e }, i) => ({ ...e, grid: i + 1 }));
}

/** model: with pace blended in; base: last season's form only, which is what the Scorecard locks once the grid is set;
 * weight: the average pull toward the measured pace; doubt: per-team spread for the season odds, where testing has a ± */
export type Forecaster = { stage: Stage; model: PodiumModel; base: PodiumModel; grid: Entry[]; block: PaceBlock | null; weight: number; doubt?: Record<string, number> };

/** the model and projected grid for one race: last season's form, plus testing, plus that weekend's practice */
export function forecaster(base: PodiumModel, pace: Pace | null | undefined) {
  const cache = new Map<string, Forecaster>();
  const make = (stage: Stage, blocks: [PaceBlock, Exclude<Stage, "form">][]): Forecaster => {
    let b = base.bundle;
    let grid = base.projectedGrid();
    let weight = 0;
    let doubt: Record<string, number> | undefined;
    for (const [blk, st] of blocks) {
      const w = teamWeights(blk, st);
      b = blendBundle(b, blk, w);
      grid = pacedGrid(grid, blk, w);
      weight = w.size ? [...w.values()].reduce((a, v) => a + v, 0) / w.size : 0;
      doubt = teamDoubt(blk, st) ?? doubt;
    }
    const model = blocks.length ? new PodiumModel(b) : base;
    return { stage, model, base, grid, block: blocks.length ? blocks[blocks.length - 1][0] : null, weight, doubt };
  };
  return (race: CalendarEntry): Forecaster => {
    const wk = pace?.weekend && pace.weekend.year === race.year && pace.weekend.round === race.round ? pace.weekend : null;
    const t = pace?.testing && pace.year === race.year ? pace.testing : null;
    const key = wk ? `wk-${race.year}-${race.round}` : t ? `t-${race.year}` : "form";
    if (!cache.has(key)) {
      const blocks: [PaceBlock, Exclude<Stage, "form">][] = [];
      if (t) blocks.push([t, "testing"]);
      if (wk) blocks.push([wk, "practice"]);
      cache.set(key, make(wk ? "practice" : t ? "testing" : "form", blocks));
    }
    return cache.get(key)!;
  };
}
