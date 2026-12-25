import type { RaceMeta, RaceResult } from "../data";

export type SeasonRace = { meta: RaceMeta; result: RaceResult };
export type DriverTally = { code: string; name: string; team: string; color: string; wins: number; podiums: number };
export type Scorecard = { races: number; favWon: number; podiumHits: number; gridHits: number; slots: number };
export type SeasonSummary = { races: number; drivers: DriverTally[]; winners: number; ribbon: { slug: string; round: number; race: string; winner: string; color: string }[]; score: Scorecard; /** the team each driver last raced for */ teams: Record<string, string> };

const top3 = (xs: { code: string; v: number }[]) => [...xs].sort((a, b) => b.v - a.v).slice(0, 3).map((x) => x.code);

export function summarize(season: SeasonRace[]): SeasonSummary {
  const sorted = [...season].sort((a, b) => a.meta.round - b.meta.round);
  const by = new Map<string, DriverTally>();
  const ribbon: SeasonSummary["ribbon"] = [];
  const teams: Record<string, string> = {};
  const score: Scorecard = { races: 0, favWon: 0, podiumHits: 0, gridHits: 0, slots: 0 };
  for (const { meta, result } of sorted) {
    const info = new Map(meta.drivers.map((d) => [d.code, d]));
    for (const d of meta.drivers) teams[d.code] = d.team;
    const podium = result.finish.filter((f) => f.pos != null && f.pos <= 3).sort((a, b) => a.pos! - b.pos!).map((f) => f.code);
    podium.forEach((code, i) => {
      const d = info.get(code);
      const t = by.get(code) ?? { code, name: d?.name ?? code, team: d?.team ?? "", color: d?.color ?? "#888", wins: 0, podiums: 0 };
      if (d) Object.assign(t, { name: d.name, team: d.team, color: d.color });
      t.podiums++;
      if (i === 0) t.wins++;
      by.set(code, t);
    });
    if (podium[0]) ribbon.push({ slug: meta.slug, round: meta.round, race: meta.race, winner: podium[0], color: info.get(podium[0])?.color ?? "#888" });
    if (meta.prior?.length && podium.length === 3) {
      const ours = top3(meta.prior.map((p) => ({ code: p.code, v: p.p })));
      const grid = top3(meta.prior.map((p) => ({ code: p.code, v: p.baseline ?? 0 })));
      score.races++;
      score.slots += 3;
      if (ours[0] === podium[0]) score.favWon++;
      score.podiumHits += ours.filter((c) => podium.includes(c)).length;
      score.gridHits += grid.filter((c) => podium.includes(c)).length;
    }
  }
  const drivers = [...by.values()].sort((a, b) => b.wins - a.wins || b.podiums - a.podiums || a.code.localeCompare(b.code));
  return { races: sorted.length, drivers, winners: drivers.filter((d) => d.wins > 0).length, ribbon, score, teams };
}
