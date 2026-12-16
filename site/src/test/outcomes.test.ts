import { outcomes } from "../model/outcomes";

const podium = [0.8, 0.6, 0.5, 0.4, 0.3, 0.18, 0.1, 0.05, 0.03, 0.02, 0.01, 0.01, 0.005, 0.005, 0.003, 0.003, 0.002, 0.002, 0.002, 0.001];
const norm = podium.map((p) => (p * 3) / podium.reduce((a, b) => a + b, 0));

test("win, top-10 and points odds are consistent with the podium odds", () => {
  const o = outcomes(norm);
  const sum = (k: "win" | "top10" | "points") => o.reduce((a, x) => a + x[k], 0);
  expect(sum("win")).toBeCloseTo(1, 5);
  expect(sum("top10")).toBeCloseTo(10, 5);
  expect(sum("points")).toBeCloseTo(101, 3);
  o.forEach((x, i) => { expect(x.win).toBeLessThanOrEqual(x.podium + 0.02); expect(x.top10).toBeGreaterThanOrEqual(x.podium - 0.02); expect(x.podium).toBe(norm[i]); });
  // stronger cars win more
  expect(o[0].win).toBeGreaterThan(o[1].win);
  expect(o[1].win).toBeGreaterThan(o[5].win);
});

test("the same grid always gives the same numbers", () => {
  expect(outcomes(norm)).toEqual(outcomes(norm));
});
