import { fireEvent, render, screen, within } from "@testing-library/react";
import type { CircuitGuide, Craft, LapState, SiteIndex } from "../data";
import { raceStory, storyLine } from "../replay/story";
import { SYSTEMS, score, settledAt, type SeasonRaces } from "../season/scoring";
import { spread } from "../components/Lines";
import { PointsRaceView } from "../views/PointsRace";
import { CraftView } from "../views/Craft";
import { character, circuitList, Circuits } from "../views/Circuits";

const d = (name: string, color: string, pos: (number | null)[], pts: number[]) => ({ name, team: "T", color, pos, pts });
// A wins twice and retires twice; B is second or better every time
const season: SeasonRaces = { races: [["1", "One"], ["2", "Two"], ["3", "Three"], ["4", "Four"]], drivers: {
  AAA: d("Ann Ace", "#f00", [1, 1, null, null], [25, 25, 0, 0]),
  BBB: d("Bea Bold", "#0f0", [2, 2, 2, 1], [18, 18, 18, 25]),
  CCC: d("Cy Cole", "#0f0", [3, 3, 1, 2], [15, 15, 25, 18]) } };

test("older points systems re-score the season, ties going to better finishes", () => {
  expect(score(season, SYSTEMS[0]).map((r) => [r.code, r.total])).toEqual([["BBB", 79], ["CCC", 73], ["AAA", 50]]);
  const wins = score(season, SYSTEMS.find((s) => s.id === "wins")!);
  expect(wins.map((r) => [r.code, r.total])).toEqual([["AAA", 2], ["BBB", 1], ["CCC", 1]]);
  expect(score(season, SYSTEMS[0]).find((r) => r.code === "CCC")!.dash).toBe(true);
});

test("a title is settled once the points left can't close the gap", () => {
  const s: SeasonRaces = { races: season.races, drivers: { AAA: d("A", "#f00", [1, 1, 1, null], [25, 25, 25, 0]), BBB: d("B", "#0f0", [2, 2, 2, 1], [18, 18, 5, 25]) } };
  expect(settledAt(score(s, SYSTEMS[0]), SYSTEMS[0])).toBe(3);
  expect(settledAt(score(season, SYSTEMS[0]), SYSTEMS[0])).toBeNull();
});

test("the points race says when another system changes the winner", () => {
  render(<PointsRaceView seasons={{ 2026: season }} />);
  expect(screen.getByRole("heading", { name: "Bea Bold comes out on top." })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Wins only" }));
  expect(screen.getByRole("heading", { name: "On wins alone, Ann Ace finishes ahead of Bea Bold." })).toBeInTheDocument();
});

test("a finished season with races missing from our data says so instead of naming a leader", () => {
  render(<PointsRaceView seasons={{ 2026: season }} ended={2026} planned={() => 6} />);
  expect(screen.getByRole("heading", { name: "Bea Bold led with 2 to go." })).toBeInTheDocument();
  expect(screen.getByText(/after 4 of 6 races\. We don't have the last 2 yet\./)).toBeInTheDocument();
});

const lap = (order: string[], sc = false, pit: string[] = []): LapState => ({ sc, battles: [], live: [], cars: order.map((c, i) => ({ d: c, pos: i + 1, gap: null, lead: null, cmp: null, age: null, pit: pit.includes(c), out: false })) });

test("the race story follows positions, safety cars, stops and the lead", () => {
  const s = raceStory({ grid: ["A", "B", "C"] }, { 1: lap(["A", "B", "C"]), 2: lap(["B", "A", "C"], true, ["A"]), 3: lap(["B", "C"], true) }, 3);
  expect(s.order.find((o) => o.code === "A")).toEqual({ code: "A", vals: [1, 1, 2, null], pits: [2] });
  expect(s.sc).toEqual([[2, 3]]);
  expect(s.led).toEqual([{ code: "A", from: 1, to: 1 }, { code: "B", from: 2, to: 3 }]);
  expect(storyLine(s, (c) => c, new Map([["B", 1], ["C", 2]]), ["A", "B", "C"])).toBe("The lead changed once. B started P2 and led for good from lap 2.");
});

test("a red-flag lap with half the field missing is drawn through, a long gap is not", () => {
  const all = [..."ABCDEFGHIJKLMNOP"], mixed = [...all.slice(8), ...all.slice(0, 8)];
  const s = raceStory({ grid: all }, { 1: lap(all), 2: lap(all), 3: lap(mixed), 4: lap(all.slice(8)), 5: lap(all), 11: lap(all) }, 11);
  expect(s.order[0].vals).toEqual([1, 1, 1, 1, 1, 1, null, null, null, null, null, 1]);
  expect(s.led).toEqual([{ code: "A", from: 1, to: 11 }]);
  expect(s.gaps).toEqual([[6, 10]]);
  expect(storyLine(s, (c) => c, new Map([["A", 1]]), all)).toBe("A won from P1.");
});

test("labels at the end of the lines never overlap", () => {
  const ys = spread([10, 11, 12, 200], 13, 0, 200);
  const sorted = [...ys].sort((a, b) => a - b);
  sorted.slice(1).forEach((y, i) => expect(y - sorted[i]).toBeGreaterThanOrEqual(13));
  expect(Math.max(...ys)).toBeLessThanOrEqual(200);
});

const race = (slug: string, location: string, circuit: string, date: string) => ({ slug, year: Number(slug.slice(0, 4)), round: 1, race: `${location} Grand Prix`, circuit, location, date, laps: 50, hasLaps: true, hasLive: true, hasPrior: true });
const index = { asOf: "2026-12-01", calendar: [{ year: 2027, round: 3, race: "Monaco Grand Prix", location: "Monte Carlo", circuitId: "monaco", circuit: "Circuit de Monaco", sessions: { quali: null, sprint: null, race: "2027-06-06" } }], teams: { 2026: { T: { color: "#f00", accent: "#800", drivers: ["AAA", "BBB"] } } },
  races: [race("2025-01", "monaco", "Circuit de Monaco", "2025-05-25"), race("2026-01", "monaco", "Circuit de Monaco", "2026-06-07"), race("2026-02", "sochi", "Sochi Autodrom", "2026-09-01")] } as unknown as SiteIndex;
const guide = (grids: number[], passes: number): CircuitGuide => ({ passes, races: grids.map((grid, i) => ({ slug: `202${6 - i}-01`, winner: "AAA", grid, passes, changes: 0, sc: false })), slots: [[2, 2, 2, 1], [2, 1, 2, 4]] });

test("circuits on the calendar come first, and small samples say so", () => {
  const list = circuitList(index, { "Circuit de Monaco": guide([1, 1], 5) }, new Date("2026-12-24"));
  expect(list.map((c) => [c.id, !!c.next])).toEqual([["monaco", true], ["sochi", false]]);
  expect(character(guide([1, 1], 5), 1, 1)).toMatch(/Only 2 races/);
  expect(character(guide([1, 1, 1], 5), 9, 9)).toMatch(/Saturday decides/);
});

test("a circuit page shows its winners and what each slot is worth", async () => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ "Circuit de Monaco": guide([1, 2], 5) }))) as unknown as typeof fetch;
  render(<Circuits index={index} strat={null} id="monaco" now={new Date("2026-12-24")} />);
  expect(await screen.findByRole("heading", { level: 1, name: "Monaco" })).toBeInTheDocument();
  expect(screen.getByText("The furthest back a winner has started is P2.")).toBeInTheDocument();
  expect(within(screen.getByRole("table", { name: /grid slot/ })).getByLabelText("50% podium, 100% points")).toBeInTheDocument();
});

test("a race the fan may not have watched keeps its winner and comeback hidden", async () => {
  localStorage.clear();
  const now = new Date("2026-06-09");
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ "Circuit de Monaco": guide([1, 2], 5) }))) as unknown as typeof fetch;
  render(<Circuits index={index} strat={null} id="monaco" now={now} />);
  expect(await screen.findByText("Result hidden until you've watched it")).toBeInTheDocument();
  const row: Craft = { name: "Ann Ace", races: 4, starts: 4, start: 8, made: 10, lost: 2, led: 5, finishes: 4, gained: 12, best: ["2026-01", 20, 5] };
  render(<CraftView data={{ 2026: { AAA: row } }} index={index} now={now} />);
  expect(screen.queryByText(/Comeback drives/)).toBeNull();
});
