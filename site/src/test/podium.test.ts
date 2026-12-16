import bundle from "./fixtures/podium_bundle.json";
import cases from "./fixtures/podium_parity.json";
import { PodiumModel, norm3 } from "../model/podium";
import type { PodiumBundle } from "../data";

const m = new PodiumModel(bundle as unknown as PodiumBundle);

test.each(cases.map((c) => [c.name, c] as const))("matches the Python model: %s", (_, c) => {
  const out = m.predict(c.entries, c.mobility);
  out.forEach((r, i) => {
    expect(r.driver).toBe(c.expected[i].driver);
    expect(Math.abs(r.p - c.expected[i].p)).toBeLessThan(1e-6);
    expect(r.baseline).toBeCloseTo(c.expected[i].baseline, 9);
  });
  expect(out.reduce((a, r) => a + r.p, 0)).toBeCloseTo(3, 6);
});

test("norm3 sums to three", () => {
  expect(norm3([2, 1, 0, -1, -2]).reduce((a, b) => a + b, 0)).toBeCloseTo(3, 6);
});

test("projected grid ranks every current driver", () => {
  const g = m.projectedGrid();
  expect(g.length).toBe(22);
  expect(g.map((e) => e.grid)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
});

test("mobility lookup by circuit name with fallback", () => {
  expect(m.mobility("Autodromo Nazionale di Monza", "Monza")).not.toBeNull();
  expect(m.mobility("Nowhere Ring", "Nowhere")).toBeNull();
});

test("explain gives each factor's effect in points, biggest first", () => {
  const g = m.projectedGrid();
  const f = m.explain(g, 0, null);
  expect(f.map((x) => x.key).sort()).toEqual(["driver", "grid", "teamPace", "teamQuali"]);
  const mags = f.map((x) => Math.abs(x.pts));
  expect(mags).toEqual([...mags].sort((a, b) => b - a));
  expect(f.find((x) => x.key === "grid")!.pts).toBeGreaterThan(0);
  expect(f.every((x) => x.detail.length > 0)).toBe(true);
});

test("explain steps add up from an average car to the shown chance", () => {
  const g = m.projectedGrid();
  for (const i of [0, 3, 10]) {
    const p = m.predict(g, null)[i].p;
    const sum = m.explain(g, i, null).reduce((a, x) => a + x.pts, 0) / 100;
    expect(m.explainBase(g, i, null) + sum).toBeCloseTo(p, 9);
    expect(m.explainBase(g, i, null)).toBeGreaterThan(0);
  }
});

test("explain is zero for a factor equal to the field average", () => {
  const g = m.projectedGrid().map((e) => ({ ...e, team: "Ferrari" }));
  expect(Math.abs(m.explain(g, 5, null).find((x) => x.key === "teamPace")!.pts)).toBeLessThan(1e-9);
});

test("why names the strongest push up and down", () => {
  const g = m.projectedGrid();
  const s = m.why(g, g.length - 1, null);
  expect(s).toMatch(/^Down: /);
});
