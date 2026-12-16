/**
 * The race-week brief: who the model favours, when the sessions are, and a few things worth watching.
 *
 * One function builds it for both the #/preview page and the weekly phone alert (scripts/race-week.ts),
 * so the alert never says something the page doesn't. It reads only what the site already has before the
 * race: the calendar, the podium model, testing/practice pace and the circuit's strategy history. Nothing
 * here looks at a result, so the alert can't spoil the race before.
 */
import type { CalendarEntry, SiteIndex } from "../data";
import type { PodiumModel } from "../model/podium";
import { outcomes } from "../model/outcomes";
import { AT_RISK, TESTING, fullCalendar } from "../season/calendar";
import { raceCall, type Basis } from "../season/forecast";
import { forecaster, type Pace } from "../season/pace";
import { conditionLines, type Profile } from "../strategy";
import { nextRace } from "../data";
import { placeName } from "../names";

export type BriefRow = { driver: string; name: string; team: string; grid: number; win: number; podium: number; baseline: number };
export type Session = { name: "Sprint" | "Qualifying" | "Race"; at: string; timed: boolean };
/** head and text for the page; short is the one line the phone alert carries */
export type Watch = { kind: "driver" | "race"; head: string; text: string; short: string };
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
  watch: Watch[];
};

const pct = (v: number) => `${Math.round(v * 100)}%`;
const last = (name: string) => name.split(" ").slice(-1)[0];
const plain = (n: string) => n.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** the strategy history for a race: by circuit name, else by place */
export function profileFor(strat: Record<string, Profile> | null | undefined, race: CalendarEntry, locations: Record<string, string>): Profile | undefined {
  if (!strat) return undefined;
  if (strat[race.circuit]) return strat[race.circuit];
  const k = Object.keys(strat).find((n) => locations[n] && [race.circuitId ?? "", race.location].some((v) => v && plain(locations[n]) === plain(v)));
  return k ? strat[k] : undefined;
}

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

export function buildBrief(args: { index: SiteIndex; model: PodiumModel; pace?: Pace | null; strat?: Record<string, Profile> | null; now: Date; slug?: string }): Brief | null {
  const { index, model, pace, strat, now } = args;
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

  const locations = Object.fromEntries(index.races.map((r) => [r.circuit, r.location]));
  const watch = watchList({ race, basis: call.basis, rows, mobility: call.mobility, avg: m.mobilityAvg(), prof: profileFor(strat, race, locations), now, started: index.races.some((r) => r.year === race.year && r.hasLaps) });
  return { race, place: placeName(race.location), basis: call.basis, days, sessions: sessionsOf(race), rows, favourite, lede, watch };
}

/** at most three things to look out for, most useful first; facts the site already shows, in a sentence each */
export function watchList(a: { race: CalendarEntry; basis: Basis; rows: BriefRow[]; mobility: number | null; avg: number | null; prof?: Profile; now: Date; started: boolean }): Watch[] {
  const out: Watch[] = [];
  const { race, rows, prof } = a;

  // where the model parts most from the grid slot's usual odds, upward: the call worth checking
  const pick = [...rows].filter((r) => r.grid > 3).sort((x, y) => y.podium - y.baseline - (x.podium - x.baseline))[0];
  if (pick && pick.podium - pick.baseline >= 0.05) {
    const from = a.basis === "grid" ? `from P${pick.grid}` : `from a projected P${pick.grid}`;
    out.push({ kind: "driver", head: `${pick.name} ${from}`, text: `The model gives ${last(pick.name)} ${pct(pick.podium)} for a podium, against ${pct(pick.baseline)} for an average car starting there.`, short: `Watch ${last(pick.name)}: ${pct(pick.podium)} for a podium from P${pick.grid}, where the usual is ${pct(pick.baseline)}.` });
  }

  const ratio = a.mobility != null && a.avg ? a.mobility / a.avg : null;
  if (ratio != null && ratio <= 0.9) out.push({ kind: "race", head: "Qualifying decides a lot", text: `Places change less here than at most tracks (${ratio.toFixed(1)}× the average), so Saturday's order tends to hold.`, short: "Places change less here than most tracks, so qualifying counts." });
  else if (ratio != null && ratio >= 1.1) out.push({ kind: "race", head: "Room to come through", text: `Places change more here than at most tracks (${ratio.toFixed(1)}× the average), so a bad grid slot can be undone.`, short: "Places change more here than most tracks." });

  if (race.sessions.sprint) out.push({ kind: "race", head: "Sprint weekend", text: "A short race on Saturday pays 8 points to the winner, and there's only one practice session to set the cars up.", short: "Sprint weekend: an extra race on Saturday." });

  const sc = conditionLines(prof).find((c) => c.k === "Safety car");
  if (sc && prof?.conditions && prof.conditions.sc / prof.conditions.races >= 0.5) out.push({ kind: "race", head: "Expect a safety car", text: `${sc.note} A well-timed one can make a cheap pit stop.`, short: `Safety car in ${sc.v} of races here.` });

  if (a.basis === "form" && !a.started) {
    const t = TESTING[race.year];
    const before = t && a.now.getTime() < Date.parse(t.from);
    const day = t ? new Date(t.from + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "";
    out.push({ kind: "race", head: "Odds from last season's form", text: before ? `Nobody has run the ${race.year} cars yet. Testing in ${t.place} from ${day} is the first real look.` : "No practice pace yet. Once the cars run, the odds lean on it.", short: "Odds still come from last season's form." });
  }

  if ((AT_RISK[race.year] ?? []).includes(race.circuitId ?? "")) out.push({ kind: "race", head: "Not certain to run", text: "This round was flagged as at risk when the calendar came out.", short: "This round was flagged as at risk." });
  if (!prof) out.push({ kind: "race", head: "New to our data", text: "No past race here in our data, so there's no strategy history to lean on.", short: "First race here in our data." });
  return out.slice(0, 3);
}

/** the phone alert: the race, the favourite, and one thing worth watching, about this race where there is one */
export function alertFor(b: Brief, siteUrl: string): { title: string; body: string; url: string; tag: string } {
  const when = b.days === 0 ? "today" : b.days === 1 ? "tomorrow" : `in ${b.days} days`;
  const w = b.watch.find((x) => x.kind === "race") ?? b.watch[0];
  const body = [b.lede, w?.short ?? ""].filter(Boolean).join(" ");
  return {
    title: `${b.race.race}, race ${when}`,
    body,
    url: `${siteUrl.replace(/\/?$/, "/")}#/preview/${b.race.year}-${b.race.round}`,
    tag: `brief-${b.race.year}-${b.race.round}`,
  };
}

/** whether the weekly run should send: race day is this coming weekend (Thursday run → 2 to 4 days out) */
export function isRaceWeek(b: Brief | null, maxDays = 6): boolean {
  return !!b && b.basis !== "done" && b.days >= 0 && b.days <= maxDays;
}
