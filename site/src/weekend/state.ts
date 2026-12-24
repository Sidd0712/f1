import { raceEnd } from "../season/calendar";
import { nextRace, type CalendarEntry, type RaceEntry, type SiteIndex } from "../data";

export type WeekendGrid = { year: number; round: number; grid: { driver: string; team: string; grid: number }[] };
export type WeekendState =
  | { kind: "gate"; gated: RaceEntry; next: CalendarEntry | null }
  | { kind: "grid"; next: CalendarEntry; grid: WeekendGrid; last?: RaceEntry }
  | { kind: "pre"; next: CalendarEntry; last?: RaceEntry }
  | { kind: "done" };

/** how long after a race the home page still asks whether you've watched it */
export const GATE_DAYS = 14;

const KEY = (slug: string) => `ri.watched.${slug}`;
const session = new Set<string>();

export function readWatched(slug: string): boolean {
  if (session.has(slug)) return true;
  try {
    return localStorage.getItem(KEY(slug)) === "1";
  } catch {
    return false;
  }
}

export function markWatched(slug: string): void {
  session.add(slug);
  try {
    localStorage.setItem(KEY(slug), "1");
  } catch {
    /* per-viewer convenience only */
  }
}

/** A race by its slug. Timing feeds can know a race days before its laps are exported, so the calendar answers for those. */
export function raceOf(index: SiteIndex, slug: string): { name: string; date: string | null; exported: boolean } | null {
  const e = index.races.find((r) => r.slug === slug);
  if (e) return { name: e.race, date: e.date, exported: true };
  const c = index.calendar.find((r) => `${r.year}-${String(r.round).padStart(2, "0")}` === slug);
  return c ? { name: c.race, date: c.sessions.race, exported: false } : null;
}

/** recent enough that you may not have seen it, and you haven't said you have */
export function mayBeUnseen(index: SiteIndex, slug: string, now: Date): boolean {
  const date = raceOf(index, slug)?.date;
  return !!date && now.getTime() - Date.parse(date) < GATE_DAYS * 864e5 && !readWatched(slug);
}

export function weekendState(calendar: CalendarEntry[], races: RaceEntry[], weekendGrid: WeekendGrid | null | undefined, now: Date): WeekendState {
  const latest = races.filter((r) => r.hasLaps).sort((a, b) => b.year - a.year || b.round - a.round)[0];
  const next = nextRace(calendar, now);
  // ask about the latest race only while it's recent; weeks later (the off-season) the page leads with the season instead
  const recent = latest && (!latest.date || Date.parse(latest.date) + GATE_DAYS * 864e5 > now.getTime());
  if (latest && recent && !readWatched(latest.slug)) return { kind: "gate", gated: latest, next };
  if (!next) return { kind: "done" };
  // between seasons: keep the wrap up until the new season is a month out
  const lastYear = Math.max(0, ...races.filter((r) => r.hasLaps).map((r) => r.year));
  if (lastYear && next.year > lastYear && (raceEnd(next) ?? 0) - now.getTime() > 30 * 864e5) return { kind: "done" };
  // the race just watched stays a tap away, as its debrief, until the gate window closes
  const last = latest && recent ? latest : undefined;
  if (weekendGrid && weekendGrid.year === next.year && weekendGrid.round === next.round && weekendGrid.grid.length) return { kind: "grid", next, grid: weekendGrid, ...(last && { last }) };
  return { kind: "pre", next, ...(last && { last }) };
}

/** between seasons no circuit is current, so the site sits on the one that looks best at night */
export const OFFSEASON_CIRCUIT = "Marina Bay Street Circuit";

/** The circuit the home hero shows, so every page can share its photo. */
export function heroCircuit(calendar: CalendarEntry[], races: RaceEntry[], weekendGrid: WeekendGrid | null | undefined, now: Date): string {
  const st = weekendState(calendar, races, weekendGrid, now);
  if (st.kind === "gate") return st.gated.circuit;
  if (st.kind === "done") return OFFSEASON_CIRCUIT;
  return st.next.circuit;
}
