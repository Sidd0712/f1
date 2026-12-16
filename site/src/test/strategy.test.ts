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
