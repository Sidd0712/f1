import { normalizeProfiles } from "./strategy";
import { raceEnd } from "./season/calendar";
export type RaceEntry = { slug: string; year: number; round: number; race: string; circuit: string; location: string; date: string; laps: number | null; hasLaps: boolean; hasLive: boolean; hasPrior: boolean };
export type CalendarEntry = { year: number; round: number; race: string; location: string; circuit: string; circuitId?: string | null; sessions: { quali: string | null; sprint: string | null; race: string | null } };
export type Team = { color: string; accent: string; drivers: string[] };
export type Rates = Record<string, Record<string, number>>;
export type SiteIndex = { asOf: string; races: RaceEntry[]; calendar: CalendarEntry[]; teams: Record<string, Record<string, Team>>; runningOrder?: { podium: Rates; win: Rates }; weekendGrid?: { year: number; round: number; grid: { driver: string; team: string; grid: number }[] } | null; standings?: Standings | null };
/** final (or latest) championship tables from Jolpica, sprints included */
export type Standings = { year: number; round: number; drivers: { pos: number; code: string; name: string; team: string; points: number; wins: number }[]; teams: { pos: number; team: string; points: number; wins: number }[] };
export type Driver = { code: string; number: string; name: string; team: string; color: string };
export type RaceMeta = { slug: string; year: number; round: number; race: string; circuit: string; laps: number; drivers: Driver[]; grid: string[]; prior: { code: string; p: number; baseline: number | null }[] | null };
export type Car = { d: string; pos: number | null; gap: number | null; lead: number | null; cmp: string | null; age: number | null; pit: boolean; out: boolean };
export type Battle = { t: string; l: string; gap: number; closing: number | null; tyre: number | null; p: number; band: string };
export type BattleCard = { c: string; a: string; pc: number; pa: number; gap: number; kind: "catch" | "pass" | "paused"; p?: number; raw?: number; odds?: number[]; at?: number | null; closing?: boolean; rate?: number; aged?: number | null; tyres?: [string | null, number | null][]; hist?: number[]; last?: { lap: number; p: number; hit: boolean; kind?: "catch" | "pass" } | null };
export type Tally = { hi: [number, number]; lo: [number, number] };
export type LapState = { sc: boolean; cars: Car[]; battles: Battle[]; live: { d: string; podium: number; win: number }[]; cards?: BattleCard[]; tally?: Tally; paused?: boolean };
export type LapChunk = { chunk: number | "final"; from: number; to: number; laps: Record<string, LapState> };
export type RaceResult = { slug: string; finish: { code: string; pos: number | null; status: string; points: number }[] };
export type PodiumBundle = { model: Record<string, unknown>; drivers: Record<string, unknown>[]; teams: Record<string, unknown>[]; circuits: Record<string, unknown>[]; recentGrids: Record<string, unknown>[] };

const base = () => `${import.meta.env.BASE_URL}data/`;

async function get<T>(path: string): Promise<T> {
  const r = await fetch(base() + path);
  if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
  return r.json() as Promise<T>;
}

export const loadIndex = () => get<SiteIndex>("index.json");
export const loadMeta = (slug: string) => get<RaceMeta>(`races/${slug}/meta.json`);
export const loadLaps = (slug: string, chunk: number | "final") => get<LapChunk>(`races/${slug}/laps-${chunk}.json`);
export const loadResult = (slug: string) => get<RaceResult>(`races/${slug}/result.json`);
export const loadPodium = () => get<PodiumBundle>("podium.json");
// testing and practice pace; absent until the cars run
export const loadPace = () => get<import("./season/pace").Pace>("pace.json");

export function nextRace(calendar: CalendarEntry[], now: Date): CalendarEntry | null {
  const upcoming = calendar.filter((c) => (raceEnd(c) ?? -Infinity) > now.getTime());
  return upcoming.sort((a, b) => a.year - b.year || a.round - b.round)[0] ?? null;
}

export const loadHowWeKnow = () => get<{ live: Record<string, any>[]; podium: Record<string, any>[]; bands: Record<string, any>[] }>("howweknow.json");
export const loadStrategy = () => get<Parameters<typeof normalizeProfiles>[0]>("strategy.json").then(normalizeProfiles);

export type Pick = { driver: string; p: number; finish: number | null };
export type ScoredRace = { slug: string; year: number; round: number; race: string; date: string | null; source: "backtest" | "frozen"; frozenAt: string | null; picks: Pick[];
  podium: (Pick & { grid: number | null })[]; hits: number; brier: number; baseBrier: number; surprise: Pick | null };
export type Scorecard = {
  races: ScoredRace[];
  pending: { slug: string; year: number; round: number; race: string; frozenAt: string | null; picks: { driver: string; p: number }[] }[];
  seasons: { year: number; races: number; hits: number; brier: number; baseBrier: number; frozen: number }[];
  calibration: { lo: number; hi: number; predicted: number; observed: number; n: number }[];
};
// holds results, so only the Scorecard page loads it
export const loadScorecard = () => get<Scorecard>("scorecard.json");

export type Rating = { m: number; sd: number };
export type KindRating = Rating & { n: number; car?: number; mate?: { code: string; won: number; lost: number; pAhead: number | null } };
export type RatingRow = { code: string; name: string; team: string | null; overall: Rating; quali?: KindRating; race?: KindRating; carRank?: number; cars?: number };
export type RatingCheck = { years: number[]; called: number; right: number; rate: number | null };
export type Ratings = {
  asOf: string | null; lap: number; years: number[];
  kinds: Partial<Record<"quali" | "race", { sessions: number; comparisons: number; noise: number; spreadSkill: number; spreadForm: number; check?: RatingCheck }>>;
  seasons: Record<string, RatingRow[]>;
  drivers: Record<string, { name: string; quali?: Rating; race?: Rating; years: number[] }>;
};
// built from qualifying gaps and race laps, so only the Drivers page loads it
export const loadRatings = () => get<Ratings>("ratings.json");

/** Pit duels (site_export/undercut.py): the car behind stopped first (undercut) or later (overcut); worked = it came out ahead. */
export type Duel = { a: string; d: string; how: "undercut" | "overcut"; first: number; second: number; settled: number; before: number; after: number | null; worked: boolean; sc: boolean };
export type Undercut = { races: Record<string, Duel[]>; circuits: Record<string, { undercut: [number, number]; overcut: [number, number]; years: number[] }> };
export const loadUndercut = () => get<Undercut>("undercut.json");

/** Head to head for every pair who raced each other (site_export/rivals.py), keyed "AAA-BBB" alphabetically. */
export type Rivalry = { races: number; ahead: [number, number]; passes: [number, number]; last: [string, number | null, number | null, boolean, boolean][]; best: [[string, number] | null, [string, number] | null] };
export type Rivals = { pairs: Record<string, Rivalry>; names: Record<string, string>; races: Record<string, [number, string, string | null]> };
export const loadRivals = () => get<Rivals>("rivals.json");

export type DebriefCall = { t: string; l: string; lap: number; p: number; y: number };
export type TeammateCall = { a: string; b: string; p: number; quicker: string; gap: number };
export type RatingStep = { calls: TeammateCall[]; moves: Record<string, [number, number]> };
export type Debrief = {
  slug: string; year: number; round: number; race: string;
  finish: { d: string; pos: number | null; status: string }[];
  /** every driver's pre-race podium chance: the locked call when there was one, else the walk-forward backtest */
  podium?: { source: "frozen" | "backtest"; frozenAt: string | null; rows: { d: string; grid: number | null; p: number; base: number | null; finish: number | null; status: string | null }[]; hits: number; brier: number; baseBrier: number };
  /** per lap: [lap, model favourite, its win chance, the eventual winner's win chance] */
  live?: { laps: [number, string, number, number][]; winnerSince: number | null; podiumSince: number | null };
  /** hi/lo: [passes, calls, average chance] for calls at 50%+ and under */
  battles?: { fights: number; expected: number; passes: number; hi: [number, number, number | null]; lo: [number, number, number | null]; surprises: DebriefCall[]; held: DebriefCall[] };
  strategy?: { laps: number; usual: { seq: string; share: number; races: number; stints: number[] } | null; top: { d: string; finish: number; seq: string; pits: number[] }[]; onPlan: number | null };
  ratings?: Partial<Record<"quali" | "race", RatingStep>>;
};
// holds results, so only the debrief page loads it
export const loadDebrief = (slug: string) => get<Debrief>(`races/${slug}/debrief.json`);

/** Circuit guides (site_export/atlas.py). slots[i] = [starts, podiums, points finishes, median finish] from grid slot i + 1. */
export type CircuitRace = { slug: string; winner: string | null; grid: number | null; passes: number; changes: number; sc: boolean };
export type CircuitGuide = { races: CircuitRace[]; passes: number; slots: [number, number, number, number | null][] };
export const loadCircuits = () => get<Record<string, CircuitGuide>>("circuits.json");

/** What each driver did on track, per season. best = [slug, grid slot, finish] of their biggest climb. */
export type Craft = { name: string; races: number; starts: number; start: number; made: number; lost: number; led: number; finishes: number; gained: number; best: [string, number, number] | null };
export const loadCraft = () => get<Record<string, Record<string, Craft>>>("craft.json");

/** every season's Grand Prix finishes and points, for the points race; holds results */
export const loadSeasons = () => get<Record<string, import("./season/scoring").SeasonRaces>>("seasons.json");

/** What OpenF1's feeds add (site_export/trackside.py), 2023 onwards. An incident: [lap, turn, drivers, offence, outcome, penalty by driver]. */
export type Incident = [lap: number | null, turn: number | null, cars: string[], why: string | null, out: "penalty" | "clear" | "later" | "open", pen: Record<string, string>];
export type StewardsRace = { deleted: [turn: number, laps: number][]; rows: Incident[] };
export type StewardsFile = { names: Record<string, string>; races: Record<string, StewardsRace> };
// holds what happened in each race, so the pages that load it hide recent ones
export const loadStewards = () => get<StewardsFile>("stewards.json");

/** stationary seconds: mid is the middle stop, lo to hi the middle half, slow how many took over 4 s */
export type Crew = { team: string; drivers: string[]; n: number; mid: number; lo: number; hi: number; slow: number; best: number };
export type PitSeason = { races: number; timed: number; best: [secs: number, driver: string, team: string, slug: string, lap: number][]; teams: Crew[] };
export type PitsFile = { names: Record<string, string>; seasons: Record<string, PitSeason> };
export const loadPits = () => get<PitsFile>("pits.json");

/** seconds a lap lost within a second of the car ahead, with a 90% range: old is up to 2025, new the 2026 cars */
export type TrafficCost = { cost: number; lo: number; hi: number; years: number[] };
export const loadTraffic = () => get<Record<string, { old?: TrafficCost; new?: TrafficCost }>>("traffic.json");

/** The two quickest qualifying laps, at points spread evenly round the lap. gap is seconds the pole car is ahead; fade marks the stretches where it slowed with the throttle flat. */
export type PoleLap = { slug: string; who: [string, string]; /** full names */ name: [string, string]; team: [string, string]; time: [number, number]; sec: [number, number, number]; lines: [number, number]; km: number; x: number[]; y: number[]; gap: number[]; v: [number[], number[]]; fade: [number, number][] };
export const loadPole = () => get<Record<string, PoleLap[]>>("pole.json");
