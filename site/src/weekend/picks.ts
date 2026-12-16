import type { CalendarEntry, ScoredRace } from "../data";

/** a fan's podium call for one race, kept in this browser only */
export type MyPick = { slug: string; race: string; mine: string[]; model: string[]; at: string };

const KEY = "undercut.picks.v1";
export const raceSlug = (c: { year: number; round: number }) => `${c.year}-${String(c.round).padStart(2, "0")}`;

export function readPicks(): Record<string, MyPick> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { return {}; }
}

export function savePick(p: MyPick) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readPicks(), [p.slug]: p })); } catch { /* private mode: the call just isn't kept */ }
}

/** picks lock at lights out; a race with no time yet locks at the start of race day */
export const timed = (c: CalendarEntry) => (c.sessions.race?.length ?? 0) > 10;
export function lockAt(c: CalendarEntry): number | null {
  const r = c.sessions.race;
  if (!r) return null;
  return new Date(r.length <= 10 ? `${r}T00:00:00Z` : r).getTime();
}

export type Graded = { slug: string; race: string; year: number; round: number; mine: { driver: string; finish: number | null | undefined }[]; you: number; us: number };

/**
 * Your calls against ours, race by race. Ours is the Scorecard's call for that race (locked or
 * backtest); a race the Scorecard hasn't graded yet is left out.
 */
export function grade(picks: Record<string, MyPick>, races: ScoredRace[]): Graded[] {
  const out: Graded[] = [];
  for (const r of races) {
    const p = picks[r.slug];
    if (!p || p.mine.length !== 3) continue;
    const finish = new Map<string, number | null>([...r.picks, ...r.podium].map((x) => [x.driver, x.finish]));
    const top3 = new Set(r.podium.filter((x) => x.finish != null && x.finish <= 3).map((x) => x.driver));
    // undefined: finished off the podium, but the Scorecard does not say where
    const mine = p.mine.map((d) => ({ driver: d, finish: finish.has(d) ? finish.get(d)! : undefined }));
    out.push({ slug: r.slug, race: r.race, year: r.year, round: r.round, mine, you: p.mine.filter((d) => top3.has(d)).length, us: r.hits });
  }
  return out.sort((a, b) => b.year - a.year || b.round - a.round);
}
