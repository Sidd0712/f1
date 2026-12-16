import { normalizeProfile, usualPlanLabel } from "../strategy";

const name = (s: string) => s;

test("older exports are split into dry and wet plans", () => {
  const p = normalizeProfile({ races: 2, years: [2020, 2021], laps: 58, stops: {}, plans: [{ seq: "I-I", stops: 1, share: 0.5, stints: [30, 28] }, { seq: "W-I", stops: 1, share: 0.4, stints: [9, 49] }] });
  expect(p.plans).toEqual([]);
  expect(p.wet?.plans.map((x) => x.seq)).toEqual(["I-I", "W-I"]);
  expect(usualPlanLabel(p, name)).toBe("Only wet races on record");
});

test("newer exports name the wet years", () => {
  const p = normalizeProfile({ races: 1, years: [2021, 2021], laps: 44, stops: {}, dryRaces: 0, plans: [], wet: { races: 1, years: [2021], plans: [{ seq: "W", stops: 0, share: 1, stints: [3] }] } });
  expect(usualPlanLabel(p, name)).toBe("Only wet races (2021)");
  expect(usualPlanLabel(undefined, name)).toBe("No history");
});

test("race conditions read as plain facts, and only what the export has", async () => {
  const { conditionLines } = await import("../strategy");
  const base = { races: 7, years: [2019, 2026], laps: 44, stops: {}, plans: [] };
  expect(conditionLines(base)).toEqual([]);
  expect(conditionLines({ ...base, conditions: { races: 7, sc: 3 } }).map((c) => [c.k, c.v])).toEqual([["Safety car", "43%"]]);
  const all = conditionLines({ ...base, conditions: { races: 7, sc: 3, vsc: 2, pitLoss: 21.6, wear: { S: 0.081, M: 0.05, H: 0.031 } } });
  expect(all.map((c) => c.v)).toEqual(["43%", "29%", "22 s", "S 0.08 · M 0.05 · H 0.03"]);
});

test("the tyre wear model reads as plain lines, and never claims a harder tyre is quicker", async () => {
  const { tyreLines, wearAt } = await import("../strategy");
  const curve = (k: number): [number, number][] => [[1, k], [5, 5 * k], [10, 10 * k], [15, 15 * k], [20, 20 * k], [25, 25 * k], [30, 30 * k]];
  const S = { perLap: 0.1, offset: 0, stints: 20, maxAge: 30, curve: curve(0.1) };
  const M = { perLap: 0.05, offset: 0.4, stints: 20, maxAge: 30, curve: curve(0.05) };
  expect(wearAt(S, 12)).toBeCloseTo(1.2);
  expect(wearAt(S, 99)).toBeCloseTo(3.0);
  // soft costs 0.1 a lap more; it gives up its 0.4 s head start once the stint averages out past 15 laps
  expect(tyreLines({ fuel: 0.06, races: 4, stints: 40, compounds: { S, M } })).toEqual(["A new Soft is 0.4 s a lap quicker than a new Medium; over a stint longer than about 15 laps the Medium comes out ahead."]);
  const H = { ...M, offset: 0.2 };
  expect(tyreLines({ fuel: 0.06, races: 4, stints: 40, compounds: { M, H } })).toEqual(["When new, the Medium and Hard are too close to split on these races."]);
  expect(tyreLines(undefined)).toEqual([]);
});
