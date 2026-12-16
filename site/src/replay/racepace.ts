import type { LapState } from "../data";

export type PaceRow = {
  d: string;
  /** typical lap against the quickest driver's, seconds (0 for the quickest) */
  gap: number;
  laps: number;
  paceRank: number;
  finish: number | null;
  /** places finished above (+) or below (-) where their pace put them */
  vsPace: number | null;
  clean: boolean;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Each driver's race pace: the middle of their green-flag lap times, taken as the change in their gap to the
 * leader each lap (the leader's own lap time cancels when drivers are compared). Laps 1 and the in- and out-laps
 * are left out, and so are laps under a safety car and the lap after. Where a driver has 8 or more laps more than
 * 1.5 s behind the car ahead, only those count (clean air), so a car stuck in a train isn't marked slow.
 */
export function racePace(laps: Record<number, LapState>, finish: Record<string, number | null>, minLaps = 8): PaceRow[] {
  const nums = Object.keys(laps).map(Number).sort((a, b) => a - b);
  const deltas: Record<string, { all: number[]; clean: number[] }> = {};
  for (const n of nums) {
    const cur = laps[n], prev = laps[n - 1], next = laps[n + 1];
    if (n < 3 || !prev || cur.sc || prev.sc) continue;
    const before = new Map(prev.cars.map((c) => [c.d, c]));
    const after = new Map((next?.cars ?? []).map((c) => [c.d, c]));
    for (const c of cur.cars) {
      const p = before.get(c.d);
      if (!p || c.out || p.out || c.lead == null || p.lead == null || c.pit || after.get(c.d)?.pit) continue;
      const dl = c.lead - p.lead;
      if (Math.abs(dl) > 8) continue; // a lapping or a problem lap
      const r = (deltas[c.d] ??= { all: [], clean: [] });
      r.all.push(dl);
      if (c.gap == null || c.gap > 1.5) r.clean.push(dl);
    }
  }
  const rows = Object.entries(deltas).filter(([, r]) => r.all.length >= minLaps).map(([d, r]) => {
    const clean = r.clean.length >= minLaps;
    return { d, t: median(clean ? r.clean : r.all), laps: clean ? r.clean.length : r.all.length, clean };
  }).sort((a, b) => a.t - b.t);
  const best = rows[0]?.t ?? 0;
  // places compared among the drivers we have a pace for, so a retirement doesn't shift everyone
  const ranked = rows.filter((r) => finish[r.d] != null).sort((a, b) => finish[a.d]! - finish[b.d]!).map((r) => r.d);
  return rows.map((r, i) => {
    const paceRank = i + 1;
    const f = ranked.indexOf(r.d);
    const rankAmong = rows.filter((x) => finish[x.d] != null).findIndex((x) => x.d === r.d) + 1;
    return { d: r.d, gap: r.t - best, laps: r.laps, paceRank, finish: finish[r.d] ?? null, vsPace: f >= 0 ? rankAmong - (f + 1) : null, clean: r.clean };
  });
}
