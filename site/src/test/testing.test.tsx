import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import bundle from "./fixtures/podium_bundle.json";
import paceDec from "./fixtures/pace_2026_testing.json";
import { PodiumModel } from "../model/podium";
import type { PodiumBundle, SiteIndex } from "../data";
import { fullCalendar } from "../season/calendar";
import { seasonCalls } from "../season/forecast";
import { championship } from "../season/championship";
import { forecaster, teamDoubt, teamWeights, type Pace, type PaceBlock } from "../season/pace";
import { Testing, testingTab } from "../views/Testing";

const model = new PodiumModel(bundle as unknown as PodiumBundle);
// pace.json as the export wrote it in December 2026: no 2027 laps yet, 2026 testing next to how 2026 went
const december: Pace = paceDec as unknown as Pace;
// the same 2026 laps standing in for 2027 testing
const february: Pace = { ...december, testing: december.last!.testing };
const index = { asOf: "2026-12-16", calendar: [], races: [], teams: { "2026": { Mercedes: { color: "#00D7B6", accent: "#000", drivers: ["ANT", "RUS"] } } } } as unknown as SiteIndex;
const dec = new Date("2026-12-16T12:00:00Z"), feb = new Date("2027-02-28T12:00:00Z");

const block = (sd: [number, number]): PaceBlock => ({
  sessions: ["Day 1"], method: "fuel",
  teams: [{ team: "Mercedes", best: 0, long: 0, gap: 0, laps: 600, runLaps: 300, sd: sd[0] }, { team: "Ferrari", best: 0.3, long: 0.3, gap: 0.3, laps: 600, runLaps: 300, sd: sd[1] }],
});

test("a team measured less surely moves less, and stays less sure for the season", () => {
  const w = teamWeights(block([0.1, 0.6]), "testing");
  expect(w.get("Mercedes")!).toBeGreaterThan(w.get("Ferrari")!);
  expect(w.get("Mercedes")!).toBeLessThan(0.75);
  const d = teamDoubt(block([0.1, 0.6]))!;
  expect(d.Mercedes).toBeLessThan(d.Ferrari);
  expect(d.Ferrari).toBeLessThan(1);
  // the old plain summary has no ±: one weight for everyone, no per-team doubt
  const flat = teamWeights({ sessions: ["Day 1"], teams: block([0, 0]).teams.map(({ sd: _sd, ...t }) => t) }, "testing");
  expect(flat.get("Mercedes")).toBe(flat.get("Ferrari"));
  expect(teamDoubt({ sessions: [], teams: [] })).toBeUndefined();
});

test("2026 testing feeds the 2027 calls and the per-team spread of the title odds", () => {
  const fc = forecaster(model, february);
  const cal = fullCalendar([]);
  const r1 = cal.find((c) => c.year === 2027 && c.round === 1)!;
  const f = fc(r1);
  expect(f.stage).toBe("testing");
  expect(f.doubt?.["Aston Martin"]).toBeGreaterThan(f.doubt!.Mercedes); // fewest long runs
  const calls = seasonCalls(fc, cal, 2027, null, feb);
  const loose = championship(calls, null, { sims: 600, seed: 3 })!;
  const tight = championship(calls, null, { sims: 600, seed: 3, doubt: f.doubt })!;
  expect(tight.spread.byTeam).toEqual(f.doubt);
  expect(loose.drivers.map((d) => d.title)).not.toEqual(tight.drivers.map((d) => d.title));
});

test("before testing the page shows last winter next to how that season went", () => {
  render(<Testing index={index} model={model} pace={december} now={dec} />);
  expect(screen.getByText(/The 2027 cars first run in Bahrain on 24 Feb, in 70 days/)).toBeInTheDocument();
  expect(screen.getByText(/Mercedes were quickest on long runs/)).toBeInTheDocument();
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(11);
  expect(within(rows[0]).getByText("Mercedes")).toBeInTheDocument();
  expect(within(rows[0]).getByText(/1st in the season/)).toBeInTheDocument();
  expect(screen.getByText("Did testing get 2026 right?")).toBeInTheDocument();
  expect(screen.getByText("0.38%")).toBeInTheDocument();
  expect(screen.getByText("0.71%")).toBeInTheDocument();
  // tap a team: laps per day across both 2026 tests
  fireEvent.click(within(rows[0]).getByRole("button"));
  expect(screen.getByLabelText(/Laps per day: Test 1 · Day 1 86/)).toBeInTheDocument();
  expect(screen.queryByText("What testing did to the title odds")).toBeNull();
});

test("once 2027 testing is in, the page shows what it did to the title odds", async () => {
  render(<Testing index={index} model={model} pace={february} now={feb} />);
  expect(screen.getByText(/Bahrain · 6 days/)).toBeInTheDocument();
  expect(screen.getByText("What testing did to the title odds")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("table", { name: "Drivers" })).toBeInTheDocument(), { timeout: 8000 });
  expect(screen.getAllByRole("row").length).toBeGreaterThan(10);
});

test("the Testing tab shows from a month before testing until the first race", () => {
  const ix = { ...index, calendar: [] } as unknown as SiteIndex;
  expect(testingTab(ix, dec)).toBe(false);
  expect(testingTab(ix, new Date("2027-02-01T12:00:00Z"))).toBe(true);
  expect(testingTab(ix, feb)).toBe(true);
  expect(testingTab(ix, new Date("2027-04-01T12:00:00Z"))).toBe(false);
});
