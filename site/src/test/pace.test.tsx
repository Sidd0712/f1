import { render, screen, within } from "@testing-library/react";
import bundle from "./fixtures/podium_bundle.json";
import { PodiumModel } from "../model/podium";
import type { CalendarEntry, PodiumBundle, SiteIndex } from "../data";
import { FALLBACK } from "../season/calendar";
import { blendBundle, forecaster, pacedGrid, paceWeight, unsureFor, PRACTICE, SOFT_KEEP, type Pace, type PaceBlock } from "../season/pace";
import { raceCall } from "../season/forecast";
import { Season } from "../views/Season";
import { GridLab } from "../views/GridLab";

const b = bundle as unknown as PodiumBundle;
const model = new PodiumModel(b);
const form = model.teamForm();
// testing flips the order: last season's slowest team is quickest
const flipped: PaceBlock = { sessions: ["Day 1", "Day 2", "Day 3"], teams: [...form].reverse().map((t, i) => ({ team: t.team, best: i * 0.3, long: i * 0.3, gap: i * 0.3, laps: 400, runLaps: 150 })) };
const slowest = form[form.length - 1].team;
const pace: Pace = { year: 2027, testing: flipped, weekend: null };
const bahrain = FALLBACK[0], jeddah = FALLBACK[1];
const december = new Date("2026-12-15T12:00:00Z");
const march = new Date("2027-03-01T12:00:00Z");

test("more laps, more weight, and practice can count for more than testing", () => {
  const few = { ...flipped, teams: flipped.teams.map((t) => ({ ...t, laps: 50 })) };
  expect(paceWeight(few, "testing")).toBeLessThan(paceWeight(flipped, "testing"));
  expect(paceWeight(flipped, "testing")).toBeLessThan(0.5);
  expect(paceWeight(flipped, "practice")).toBeLessThan(0.6);
  expect(paceWeight({ sessions: [], teams: [] }, "testing")).toBe(0);
});

test("a team quick in testing gets a smaller qualifying gap and better race form", () => {
  const before = b.teams.find((t) => t.TeamKey === slowest)!;
  const after = blendBundle(b, flipped, 0.4).teams.find((t) => t.TeamKey === slowest)!;
  expect(after.TeamQuali as number).toBeLessThan(before.TeamQuali as number);
  expect(after.TeamPace as number).toBeGreaterThan(before.TeamPace as number);
  const untouched = blendBundle(b, { sessions: [], teams: [] }, 0.4);
  expect(untouched.teams).toEqual(b.teams);
});

test("paced grid leans toward the testing order by the weight", () => {
  const base = model.projectedGrid();
  expect(pacedGrid(base, flipped, 0)).toEqual(base);
  const full = pacedGrid(base, flipped, 1);
  expect(full[0].team).toBe(slowest);
  expect(full.map((e) => e.grid)).toEqual(base.map((_, i) => i + 1));
});

test("each race gets the stage it has data for", () => {
  const wk: Pace = { ...pace, weekend: { ...flipped, sessions: ["Practice 1"], year: 2027, round: 1, race: "Bahrain Grand Prix" } };
  const fc = forecaster(model, wk);
  expect(fc(bahrain).stage).toBe("practice");
  expect(fc(jeddah).stage).toBe("testing");
  expect(forecaster(model, null)(bahrain).stage).toBe("form");
  // pace for another season is ignored
  expect(forecaster(model, { ...pace, year: 2028 })(bahrain).stage).toBe("form");
  const p = (m: PodiumModel, grid: { driver: string; team: string; grid: number }[]) =>
    m.predict(grid, null).filter((x) => x.team === slowest).reduce((a, x) => a + x.p, 0);
  const g = model.projectedGrid();
  expect(p(fc(jeddah).model, g)).toBeGreaterThan(p(model, g));
});

const index: SiteIndex = { asOf: "2027-03-01", teams: {}, races: [], calendar: [] as CalendarEntry[] };

test("season page shows testing gaps and medium-low confidence once testing is in", () => {
  render(<Season index={index} model={model} now={march} pace={pace} />);
  expect(document.querySelector(".conf")!.textContent).toBe("Medium-low");
  const table = screen.getByRole("table", { name: "Car performance" });
  const row = within(table).getByText(slowest).closest("[role=row]") as HTMLElement;
  expect(within(row).getByText("+0.00%")).toBeInTheDocument();
  expect(screen.getByText(/every call is medium-low for now/)).toBeInTheDocument();
});

test("before testing nothing changes", () => {
  render(<Season index={index} model={model} now={december} pace={null} />);
  expect(document.querySelector(".conf")!.textContent).toBe("Low");
});

test("grid lab starts from the paced grid", () => {
  render(<GridLab index={index} model={model} now={march} pick="2027-2" pace={pace} />);
  expect(screen.getAllByText(/Medium-low/).length).toBeGreaterThan(0);
  const first = screen.getAllByRole("button", { name: /^P\d+ / })[0].getAttribute("data-code");
  const paced = forecaster(model, pace)(jeddah).grid[0].driver;
  expect(first).toBe(paced);
});

const spread = (ps: { p: number }[]) => Math.max(...ps.map((x) => x.p)) - Math.min(...ps.map((x) => x.p));
const sum = (ps: { p: number }[]) => ps.reduce((a, x) => a + x.p, 0);

test("odds on a projected grid are softer, and the real grid is left alone", () => {
  const fc = forecaster(model, null)(bahrain);
  const guess = raceCall(fc, bahrain, null, december);
  expect(spread(guess.preds)).toBeLessThan(spread(guess.raw!));
  expect(sum(guess.preds)).toBeCloseTo(3, 5);
  // the usual rate for the slot softens with it
  expect(guess.preds[0].baseline).toBeLessThan(guess.raw![0].baseline);
  const real = { year: 2027, round: 1, grid: fc.grid } as Parameters<typeof raceCall>[2];
  expect(raceCall(fc, bahrain, real, december).preds).toEqual(model.predict(fc.grid, model.mobility(bahrain.circuit, bahrain.location)));
});

test("two practice sessions bring in each driver's own pace; one session doesn't", () => {
  const [a, z] = [model.projectedGrid()[0].driver, model.projectedGrid()[5].driver];
  const wk: PaceBlock = { ...flipped, sessions: ["Practice 1", "Practice 2"], drivers: { [a]: { last: 1, long: null }, [z]: { last: 0, long: -0.5 } } };
  expect(unsureFor({ ...wk, sessions: ["Practice 1"] }, "practice")).toEqual({ keep: SOFT_KEEP });
  expect(unsureFor(wk, "testing")).toEqual({ keep: SOFT_KEEP });
  const u = unsureFor(wk, "practice");
  expect(u.keep).toBe(PRACTICE.keep);
  expect(u.shift!.get(a)).toBeCloseTo(PRACTICE.last * 0.5);
  // the only long run is its own average, so it adds nothing
  expect(u.shift!.get(z)).toBeCloseTo(PRACTICE.last * -0.5);
  const grid = model.projectedGrid();
  const plain = new PodiumModel(b, { keep: PRACTICE.keep }), m = new PodiumModel(b, u);
  const p = (x: PodiumModel, d: string) => x.predict(grid).find((r) => r.driver === d)!.p;
  expect(p(m, z)).toBeGreaterThan(p(plain, z));
  expect(p(m, a)).toBeLessThan(p(plain, a));
  // the reasons still add up to the chance shown, and say where the driver part came from
  const i = grid.findIndex((e) => e.driver === z);
  const base = m.explainBase(grid, i);
  expect(base).toBeGreaterThan(0);
  expect(base).toBeLessThan(0.3);
  expect(m.explain(grid, i).find((f) => f.key === "driver")!.detail).toMatch(/plus practice pace/);
});
