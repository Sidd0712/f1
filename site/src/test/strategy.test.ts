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
