import { render, screen, within } from "@testing-library/react";
import bundle from "./fixtures/podium_bundle.json";
import { PodiumModel } from "../model/podium";
import type { CalendarEntry, PodiumBundle, SiteIndex } from "../data";
import { FALLBACK } from "../season/calendar";
import { blendBundle, forecaster, pacedGrid, paceWeight, type Pace, type PaceBlock } from "../season/pace";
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
  expect(within(screen.getAllByTestId("race-card")[0]).getByText(/Medium-low/)).toBeInTheDocument();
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
