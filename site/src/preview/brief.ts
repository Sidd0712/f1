/**
 * The race-week brief: who the model favours, when the sessions are, and the odds.
 *
 * It reads only what the site already has before the race (the calendar, the podium model and
 * testing/practice pace), never a result.
 */
import type { CalendarEntry, SiteIndex } from "../data";
import type { PodiumModel } from "../model/podium";
import { outcomes } from "../model/outcomes";
import { fullCalendar } from "../season/calendar";
import { raceCall, type Basis } from "../season/forecast";
import { forecaster, type Pace } from "../season/pace";
import { nextRace } from "../data";
import { placeName } from "../names";

export type BriefRow = { driver: string; name: string; team: string; grid: number; win: number; podium: number; baseline: number };
export type Session = { name: "Sprint" | "Qualifying" | "Race"; at: string; timed: boolean };
export type Brief = {
  race: CalendarEntry;
  place: string;
  basis: Basis;
  /** whole days from now to race day; 0 on the day */
  days: number;
  sessions: Session[];
  rows: BriefRow[];
  favourite: BriefRow;
  lede: string;
};

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function sessionsOf(c: CalendarEntry): Session[] {
  const rows: Session[] = [];
  const add = (name: Session["name"], v: string | null) => v && rows.push({ name, at: v, timed: v.length > 10 });
  add("Sprint", c.sessions.sprint);
  add("Qualifying", c.sessions.quali);
  add("Race", c.sessions.race);
  return rows.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** the race a brief is about: the one named by "2027-3", else the next one to run */
export function pickRace(calendar: CalendarEntry[], now: Date, slug?: string): CalendarEntry | null {
  const m = slug?.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return calendar.find((c) => c.year === +m[1] && c.round === +m[2]) ?? null;
  return nextRace(calendar, now);
}

export function buildBrief(args: { index: SiteIndex; model: PodiumModel; pace?: Pace | null; now: Date; slug?: string }): Brief | null {
  const { index, model, pace, now } = args;
  const cal = fullCalendar(index.calendar);
  const race = pickRace(cal, now, args.slug);
  if (!race) return null;
  const fc = forecaster(model, pace)(race);
  const call = raceCall(fc, race, index.weekendGrid, now);
  const m = call.basis === "grid" ? fc.base : fc.model;
  const odds = outcomes(call.preds.map((p) => p.p));
  const rows: BriefRow[] = call.preds
    .map((p, i) => ({ driver: p.driver, name: m.displayName(p.driver), team: p.team, grid: p.grid, win: odds[i].win, podium: p.p, baseline: p.baseline }))
    .sort((a, b) => b.win - a.win || b.podium - a.podium);
  const favourite = rows[0];
  const raceDay = Date.parse((race.sessions.race ?? "").slice(0, 10));
  const days = Math.max(0, Math.round((raceDay - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 864e5));

  const second = rows[1];
  const close = second && favourite.win - second.win < 0.05;
  const lede = close
    ? `${favourite.name} and ${second.name} go in level: ${pct(favourite.win)} and ${pct(second.win)} to win.`
    : `${favourite.name} goes in as favourite, ${pct(favourite.win)} to win and ${pct(favourite.podium)} for a podium.`;

  return { race, place: placeName(race.location), basis: call.basis, days, sessions: sessionsOf(race), rows, favourite, lede };
}
