/**
 * Championship odds: play out the rest of a season many times, race by race, sprints included.
 *
 * Each race's finishing order is drawn the same way as the race odds (model/outcomes.ts): a Plackett-Luce
 * race whose strengths reproduce that race's podium chances, with a flat retirement rate. On its own that
 * would treat every race as an independent coin toss around a pecking order we know exactly, which makes
 * the favourite look far surer than they are. So each simulated season also draws its own pecking order:
 * every team gets a pace offset for the whole season (bigger before the cars have run, shrinking as races
 * are run), every driver a smaller one, and each team's offset keeps drifting a little race to race for
 * car development. Points already scored come from the real standings, so the odds move with the season.
 *
 * Leak-free by construction: the inputs are the pre-race calls the page already shows and the standings
 * after the last race the export has. A race beyond those standings is simulated even if it has been run.
 */
import type { Standings } from "../data";
import { POINTS, rng, strengths } from "../model/outcomes";
import type { RaceCall } from "./forecast";
import type { Stage } from "./pace";

export const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];

export type DriverOdds = { driver: string; team: string; now: number; mean: number; lo: number; hi: number; title: number; alive: boolean };
export type TeamOdds = { team: string; now: number; mean: number; lo: number; hi: number; title: number; alive: boolean };
/** team: log-strength spread of each team's season pace; byTeam: per-team multiplier on it (testing measured some cars better) */
export type Spread = { team: number; driver: number; drift: number; byTeam?: Record<string, number> };
export type Championship = {
  year: number;
  sims: number;
  /** standings round the points start from; 0 before the season */
  fromRound: number;
  racesLeft: number;
  sprintsLeft: number;
  spread: Spread;
  /** a driver can no longer be caught */
  decided: string | null;
  drivers: DriverOdds[];
  teams: TeamOdds[];
};

/**
 * How unsure we are of the pecking order, in the model's log-strength units (about 1 = the gap between a
 * podium regular and a car that gets one every few races). Judgement calls, not fitted yet: before testing a
 * team's pace can move about this much from last season's form in a year without a big rule change; less once
 * testing or practice has been seen, and less again with every race run, because the form inputs then come
 * from this season. Drivers get a smaller spread of their own (a teammate can beat the car's usual order).
 */
export function spreadFor(stage: Stage, racesRun: number): Spread {
  const base = stage === "form" && racesRun === 0 ? 0.9 : stage === "practice" ? 0.5 : 0.6;
  const shrink = Math.sqrt(4 / (4 + racesRun));
  return { team: base * shrink, driver: 0.35 * shrink, drift: 0.06 };
}

/** byTeam multipliers are relative to the average team, whose spread spreadFor already sets for the stage */
function meanDoubt(by: Record<string, number>): number {
  const v = Object.values(by);
  return v.length ? v.reduce((a, x) => a + x, 0) / v.length : 1;
}

const DNF = 0.07;
const SPRINT_DNF = 0.04;

function gauss(rand: () => number): number {
  const u = rand() || 1e-12;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

function quantile(sorted: Float64Array, q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
}

const looseTeam = (s: string) => s.toLowerCase().replace(/\b(f1|team|racing|formula one|scuderia)\b/g, "").replace(/[^a-z]/g, "");
function sameTeam(a: string, b: string): boolean {
  const x = looseTeam(a), y = looseTeam(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
}

export function championship(calls: RaceCall[], standings: Standings | null | undefined, opts: { sims?: number; seed?: number; spread?: Spread; doubt?: Record<string, number> } = {}): Championship | null {
  if (!calls.length) return null;
  const year = calls[0].race.year;
  const table = standings && standings.year === year ? standings : null;
  const fromRound = table?.round ?? 0;
  // the simulated seasons already draw their own doubt about the pecking order, so softened race odds would count it twice
  const left = calls.filter((c) => c.race.round > fromRound).sort((a, b) => a.race.round - b.race.round).map((c) => ({ ...c, preds: c.raw ?? c.preds }));
  const lineup = (left[0] ?? calls[calls.length - 1]).preds;

  // everyone who has points or a seat: drivers who lost their seat keep their points but score no more
  const drivers: { driver: string; team: string }[] = lineup.map((p) => ({ driver: p.driver, team: p.team }));
  for (const d of table?.drivers ?? []) if (!drivers.some((x) => x.driver === d.code)) drivers.push({ driver: d.code, team: d.team });
  const n = drivers.length;
  const at = new Map(drivers.map((d, i) => [d.driver, i]));
  const startPts = drivers.map((d) => table?.drivers.find((s) => s.code === d.driver)?.points ?? 0);
  const startWins = drivers.map((d) => table?.drivers.find((s) => s.code === d.driver)?.wins ?? 0);

  const teamNames = [...new Set(lineup.map((p) => p.team))];
  for (const t of table?.teams ?? []) if (!teamNames.some((x) => sameTeam(x, t.team))) teamNames.push(t.team);
  const teamOf = drivers.map((d) => Math.max(0, teamNames.findIndex((t) => sameTeam(t, d.team))));
  const teamStart = teamNames.map((t, k) => {
    const row = table?.teams.find((s) => sameTeam(s.team, t));
    return row ? row.points : drivers.reduce((a, _, i) => a + (teamOf[i] === k ? startPts[i] : 0), 0);
  });

  const spread0 = opts.spread ?? spreadFor(left[0]?.basis === "grid" || left[0]?.basis === "done" ? "practice" : (left[0]?.basis ?? "form"), fromRound);
  const spread: Spread = opts.doubt ? { ...spread0, byTeam: opts.doubt } : spread0;
  const sims = opts.sims ?? 4000;
  const rand = rng(opts.seed ?? 2027);

  // one set of strengths per distinct call: before testing every race shares the same odds
  const fitted = new Map<string, Float64Array>();
  const races = left.map((c) => {
    const key = c.preds.map((p) => `${p.driver}:${p.p.toFixed(5)}`).join("|");
    if (!fitted.has(key)) {
      const w = strengths(c.preds.map((p) => p.p), 7, DNF);
      const arr = new Float64Array(n).fill(-1e6); // not entered
      c.preds.forEach((p, j) => { const i = at.get(p.driver); if (i !== undefined) arr[i] = w[j]; });
      fitted.set(key, arr);
    }
    return { logw: fitted.get(key)!, sprint: !!c.race.sessions.sprint };
  });
  const sprintsLeft = races.filter((r) => r.sprint).length;
  const maxLeft = races.length * POINTS[0] + sprintsLeft * SPRINT_POINTS[0];

  const T = teamNames.length;
  // before testing every team is equally unknown; after it, a car with plenty of clean long runs is less of a guess
  const teamMult = teamNames.map((t) => {
    const k = spread.byTeam && Object.keys(spread.byTeam).find((x) => sameTeam(x, t));
    return k ? spread.byTeam![k] / meanDoubt(spread.byTeam!) : 1;
  });
  const pts = new Float64Array(n), wins = new Float64Array(n), tpts = new Float64Array(T);
  const finalPts = Array.from({ length: n }, () => new Float64Array(sims));
  const finalTeam = Array.from({ length: T }, () => new Float64Array(sims));
  const dTitle = new Float64Array(n), tTitle = new Float64Array(T), dMean = new Float64Array(n), tMean = new Float64Array(T);
  const teamOff = new Float64Array(T), drvOff = new Float64Array(n), key = new Float64Array(n);
  const idx = Array.from({ length: n }, (_, i) => i);

  const run = (logw: Float64Array, scale: number[], dnf: number, countWin: boolean) => {
    for (let i = 0; i < n; i++) key[i] = logw[i] + teamOff[teamOf[i]] + drvOff[i] - Math.log(-Math.log(rand() || 1e-12)) + (rand() < dnf ? -1e5 : 0);
    idx.sort((a, b) => key[b] - key[a]);
    for (let pos = 0; pos < scale.length && pos < n; pos++) {
      const i = idx[pos];
      if (key[i] < -1e4) break; // retired or not entered: no points
      pts[i] += scale[pos];
      tpts[teamOf[i]] += scale[pos];
      if (pos === 0 && countWin) wins[i]++;
    }
  };

  for (let s = 0; s < sims; s++) {
    pts.set(startPts); wins.set(startWins); tpts.set(teamStart);
    for (let t = 0; t < T; t++) teamOff[t] = spread.team * teamMult[t] * gauss(rand);
    for (let i = 0; i < n; i++) drvOff[i] = spread.driver * gauss(rand);
    for (const r of races) {
      if (r.sprint) run(r.logw, SPRINT_POINTS, SPRINT_DNF, false);
      run(r.logw, POINTS, DNF, true);
      for (let t = 0; t < T; t++) teamOff[t] += spread.drift * gauss(rand);
    }
    // title: most points, then most wins, then a coin toss
    let best = 0;
    for (let i = 1; i < n; i++) if (pts[i] > pts[best] || (pts[i] === pts[best] && (wins[i] > wins[best] || (wins[i] === wins[best] && rand() < 0.5)))) best = i;
    dTitle[best]++;
    let tb = 0;
    for (let t = 1; t < T; t++) if (tpts[t] > tpts[tb] || (tpts[t] === tpts[tb] && rand() < 0.5)) tb = t;
    tTitle[tb]++;
    for (let i = 0; i < n; i++) { finalPts[i][s] = pts[i]; dMean[i] += pts[i]; }
    for (let t = 0; t < T; t++) { finalTeam[t][s] = tpts[t]; tMean[t] += tpts[t]; }
  }

  const leadD = Math.max(...startPts), leadT = Math.max(...teamStart);
  const out: DriverOdds[] = drivers.map((d, i) => {
    const f = finalPts[i].sort();
    return { driver: d.driver, team: d.team, now: startPts[i], mean: dMean[i] / sims, lo: quantile(f, 0.1), hi: quantile(f, 0.9), title: dTitle[i] / sims, alive: startPts[i] + (at.has(d.driver) && i < lineup.length ? maxLeft : 0) >= leadD };
  }).sort((a, b) => b.title - a.title || b.mean - a.mean || b.now - a.now);
  const teams: TeamOdds[] = teamNames.map((t, k) => {
    const f = finalTeam[k].sort();
    return { team: t, now: teamStart[k], mean: tMean[k] / sims, lo: quantile(f, 0.1), hi: quantile(f, 0.9), title: tTitle[k] / sims, alive: teamStart[k] + 2 * maxLeft >= leadT };
  }).sort((a, b) => b.title - a.title || b.mean - a.mean || b.now - a.now);

  const stillIn = out.filter((d) => d.alive);
  const decided = stillIn.length === 1 && table ? stillIn[0].driver : null;
  return { year, sims, fromRound, racesLeft: races.length, sprintsLeft, spread, decided, drivers: out, teams };
}
