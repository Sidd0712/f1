import type { CalendarEntry, PodiumBundle } from "../data";
import { PodiumModel, type Entry } from "../model/podium";

export type TeamPace = { team: string; best: number; long: number | null; gap: number; laps: number; runLaps: number };
export type PaceBlock = { sessions: string[]; teams: TeamPace[] };
export type Pace = { year: number; testing: PaceBlock | null; weekend: (PaceBlock & { year: number; round: number; race: string }) | null };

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

/**
 * Blend measured pace into the bundle's team form. TeamQuali (average % off pole) moves toward the measured gap by w;
 * TeamPace (race results) moves along last season's line between the two, so a team that finds a second in testing
 * also gets the race results teams that quick usually get.
 */
export function blendBundle(b: PodiumBundle, block: PaceBlock, w: number): PodiumBundle {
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
    const q2 = (1 - w) * q + w * m.gap;
    const p = num(t.TeamPace);
    return { ...t, TeamQuali: q2, TeamPace: p === null ? p : Math.max(0, p + slope * (q2 - q)) };
  });
  return { ...b, teams };
}

/** projected grid that leans toward the measured pace order by w; teammates keep last season's order */
export function pacedGrid(base: Entry[], block: PaceBlock, w: number): Entry[] {
  const rank = new Map(block.teams.map((t, i) => [t.team, i]));
  const seen = new Map<string, number>();
  const scored = [...base].sort((a, b) => a.grid - b.grid).map((e) => {
    const k = seen.get(e.team) ?? 0;
    seen.set(e.team, k + 1);
    const r = rank.get(e.team);
    const slot = r === undefined ? e.grid : 2 * r + 1 + k;
    return { e, s: (1 - w) * e.grid + w * slot };
  });
  return scored.sort((a, b) => a.s - b.s || a.e.grid - b.e.grid).map(({ e }, i) => ({ ...e, grid: i + 1 }));
}

/** model: with pace blended in; base: last season's form only, which is what the Scorecard locks once the grid is set */
export type Forecaster = { stage: Stage; model: PodiumModel; base: PodiumModel; grid: Entry[]; block: PaceBlock | null; weight: number };

/** the model and projected grid for one race: last season's form, plus testing, plus that weekend's practice */
export function forecaster(base: PodiumModel, pace: Pace | null | undefined) {
  const cache = new Map<string, Forecaster>();
  const make = (stage: Stage, blocks: [PaceBlock, Exclude<Stage, "form">][]): Forecaster => {
    let b = base.bundle;
    let grid = base.projectedGrid();
    let weight = 0;
    for (const [blk, st] of blocks) {
      const w = paceWeight(blk, st);
      b = blendBundle(b, blk, w);
      grid = pacedGrid(grid, blk, w);
      weight = w;
    }
    const model = blocks.length ? new PodiumModel(b) : base;
    return { stage, model, base, grid, block: blocks.length ? blocks[blocks.length - 1][0] : null, weight };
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
