import bundle from "./fixtures/podium_bundle.json";
import { PodiumModel } from "../model/podium";
import type { CalendarEntry, PodiumBundle, Standings } from "../data";
import { fullCalendar } from "../season/calendar";
import { seasonCalls } from "../season/forecast";
import { forecaster } from "../season/pace";
import { championship, spreadFor } from "../season/championship";

const model = new PodiumModel(bundle as unknown as PodiumBundle);
const abuDhabi: CalendarEntry = { year: 2026, round: 23, race: "Abu Dhabi Grand Prix", location: "Abu Dhabi", circuitId: "yas_marina", circuit: "Yas Marina Circuit", sessions: { quali: null, sprint: null, race: "2026-12-06T13:00:00Z" } };
const december = new Date("2026-12-15T12:00:00Z");
const calls = seasonCalls(forecaster(model, null), fullCalendar([abuDhabi]), 2027, null, december);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test("title odds add up to one and points add up to what the races hand out", () => {
  const c = championship(calls, null, { sims: 800 })!;
  expect(c.racesLeft).toBe(24);
  expect(c.sprintsLeft).toBe(10);
  expect(sum(c.drivers.map((d) => d.title))).toBeCloseTo(1, 9);
  expect(sum(c.teams.map((t) => t.title))).toBeCloseTo(1, 9);
  // 24 races of 101 points and 10 sprints of 36: retirements pass their points down the order
  const total = sum(c.drivers.map((d) => d.mean));
  expect(total).toBeCloseTo(24 * 101 + 10 * 36, 6);
  expect(sum(c.teams.map((t) => t.mean))).toBeCloseTo(total, 6);
  for (const d of c.drivers) expect(d.lo).toBeLessThanOrEqual(d.hi);
  expect(c.drivers.every((d) => d.now === 0 && d.alive)).toBe(true);
});

test("the same inputs always give the same odds", () => {
  const a = championship(calls, null, { sims: 300 })!;
  const b = championship(calls, null, { sims: 300 })!;
  expect(a.drivers.map((d) => [d.driver, d.title])).toEqual(b.drivers.map((d) => [d.driver, d.title]));
});

test("the favourite is the driver the race model likes most", () => {
  const c = championship(calls, null, { sims: 1500 })!;
  const best = [...calls[0].preds].sort((a, b) => b.p - a.p)[0];
  expect(c.drivers[0].driver).toBe(best.driver);
  expect(c.teams[0].team).toBe(best.team);
});

test("not knowing the cars' pace spreads the title odds out", () => {
  const sure = championship(calls, null, { sims: 1500, spread: { team: 0, driver: 0, drift: 0 } })!;
  const unsure = championship(calls, null, { sims: 1500, spread: spreadFor("form", 0) })!;
  expect(unsure.drivers[0].title).toBeLessThan(sure.drivers[0].title);
  const contenders = (c: typeof sure) => c.drivers.filter((d) => d.title >= 0.01).length;
  expect(contenders(unsure)).toBeGreaterThan(contenders(sure));
  expect(spreadFor("testing", 0).team).toBeLessThan(spreadFor("form", 0).team);
  expect(spreadFor("form", 12).team).toBeLessThan(spreadFor("form", 0).team);
});

const lineup = calls[0].preds;
function table(round: number, pts: Record<string, number>): Standings {
  const drivers = lineup.map((p) => ({ pos: 0, code: p.driver, name: p.driver, team: p.team, points: pts[p.driver] ?? 0, wins: 0 }));
  const teams = [...new Set(lineup.map((p) => p.team))].map((t) => ({ pos: 0, team: t, points: sum(drivers.filter((d) => d.team === t).map((d) => d.points)), wins: 0 }));
  return { year: 2027, round, drivers, teams };
}

test("points already scored count, and only the races after the standings are played out", () => {
  const backmarker = [...lineup].sort((a, b) => a.p - b.p)[0].driver;
  const c = championship(calls, table(20, { [backmarker]: 400 }), { sims: 800 })!;
  expect(c.fromRound).toBe(20);
  expect(c.racesLeft).toBe(4);
  expect(c.sprintsLeft).toBe(3); // Sao Paulo, Qatar, Abu Dhabi
  const b = c.drivers.find((d) => d.driver === backmarker)!;
  expect(b.now).toBe(400);
  expect(b.lo).toBeGreaterThanOrEqual(400);
  // 4 races and 3 sprints are worth 124 at most, so nobody else can catch 400
  expect(b.title).toBe(1);
  expect(c.decided).toBe(backmarker);
  expect(c.drivers.filter((d) => d.alive).map((d) => d.driver)).toEqual([backmarker]);
});

test("last season's standings don't count toward the new one", () => {
  const old = { ...table(23, { [lineup[0].driver]: 400 }), year: 2026 };
  const c = championship(calls, old, { sims: 200 })!;
  expect(c.fromRound).toBe(0);
  expect(c.drivers.every((d) => d.now === 0)).toBe(true);
});

test("a driver who lost their seat keeps their points but can't score more", () => {
  const st = table(5, {});
  st.drivers.push({ pos: 0, code: "OLD", name: "Old Driver", team: lineup[0].team, points: 30, wins: 1 });
  const c = championship(calls, st, { sims: 300 })!;
  const old = c.drivers.find((d) => d.driver === "OLD")!;
  expect(old.lo).toBe(30);
  expect(old.hi).toBe(30);
});

test("constructor names from the standings match the site's team names", () => {
  const st = table(3, {});
  st.teams = st.teams.map((t) => ({ ...t, team: t.team === "Red Bull Racing" ? "Red Bull" : t.team === "Haas F1 Team" ? "Haas F1 Team" : t.team, points: t.team === "Red Bull Racing" ? 90 : 0 }));
  const c = championship(calls, st, { sims: 200 })!;
  expect(c.teams).toHaveLength(new Set(lineup.map((p) => p.team)).size);
  expect(c.teams.find((t) => t.team === "Red Bull Racing")!.now).toBe(90);
});

test("the season page leads with the title favourite and lists both championships", async () => {
  const { render, screen, within } = await import("@testing-library/react");
  const { Season } = await import("../views/Season");
  const index = { asOf: "2026-12-14", teams: {}, races: [], calendar: [abuDhabi] };
  render(<Season index={index} model={model} now={december} />);
  const drivers = await screen.findByRole("table", { name: "Drivers" }, { timeout: 5000 });
  expect(within(drivers).getAllByTestId("title-row")).toHaveLength(10);
  expect(within(screen.getByRole("table", { name: "Constructors" })).getAllByTestId("title-row")).toHaveLength(new Set(lineup.map((p) => p.team)).size);
  expect(screen.getByText("Title favourite")).toBeInTheDocument();
  expect(screen.getByText(/play out the 2027 season 3,000 times, race by race, 10 sprints included/)).toBeInTheDocument();
});
