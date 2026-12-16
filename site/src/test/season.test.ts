import { summarize, type SeasonRace } from "../weekend/season";

const d = (code: string, team: string, color: string) => ({ code, number: "0", name: code, team, color });
const drivers = [d("AAA", "Red", "#f00"), d("BBB", "Blue", "#00f"), d("CCC", "Green", "#0f0"), d("DDD", "Grey", "#888")];
const race = (round: number, order: string[], prior: [string, number, number][]): SeasonRace => ({
  meta: { slug: `2026-${round}`, year: 2026, round, race: `R${round}`, circuit: "x", laps: 50, drivers, grid: order, prior: prior.map(([code, p, baseline]) => ({ code, p, baseline })) },
  result: { slug: `2026-${round}`, finish: order.map((code, i) => ({ code, pos: i + 1, status: "Finished", points: 0 })) },
});

test("summarize tallies wins, podiums and how our pre-race picks did against the grid", () => {
  const s = summarize([
    race(2, ["BBB", "AAA", "DDD", "CCC"], [["AAA", 0.9, 0.9], ["BBB", 0.8, 0.5], ["CCC", 0.6, 0.8], ["DDD", 0.1, 0.2]]),
    race(1, ["AAA", "BBB", "CCC", "DDD"], [["AAA", 0.9, 0.9], ["BBB", 0.8, 0.8], ["CCC", 0.5, 0.7], ["DDD", 0.1, 0.1]]),
  ]);
  expect(s.races).toBe(2);
  expect(s.drivers.map((x) => [x.code, x.wins, x.podiums])).toEqual([["AAA", 1, 2], ["BBB", 1, 2], ["CCC", 0, 1], ["DDD", 0, 1]]);
  expect(s.winners).toBe(2);
  expect(s.ribbon.map((r) => [r.round, r.winner, r.color])).toEqual([[1, "AAA", "#f00"], [2, "BBB", "#00f"]]);
  // Race 1: ours AAA,BBB,CCC = 3 hits, favourite won. Race 2: ours AAA,BBB,CCC vs podium BBB,AAA,DDD = 2 hits; grid AAA,CCC,BBB = 2 hits.
  expect(s.score).toEqual({ races: 2, favWon: 1, podiumHits: 5, gridHits: 5, slots: 6 });
});

test("podium count range covers the middle 90% of outcomes", async () => {
  const { countRange } = await import("../season/forecast");
  expect(countRange([])).toEqual([0, 0]);
  expect(countRange(Array(20).fill(1))).toEqual([20, 20]);
  const [a, b] = countRange(Array(24).fill(0.5));
  expect(a).toBeGreaterThanOrEqual(7); expect(b).toBeLessThanOrEqual(17); expect(a).toBeLessThan(12); expect(b).toBeGreaterThan(12);
});
