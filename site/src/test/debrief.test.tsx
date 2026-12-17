import { fireEvent, render, screen } from "@testing-library/react";
import { DebriefView } from "../views/Debrief";
import type { Debrief, RaceMeta, SiteIndex } from "../data";
import { weekendState } from "../weekend/state";

const races = [
  { slug: "2026-21", year: 2026, round: 21, race: "Qatar Grand Prix", circuit: "Lusail", location: "Lusail", date: "2026-11-29", laps: 4, hasLaps: true, hasLive: true, hasPrior: true },
  { slug: "2026-20", year: 2026, round: 20, race: "Brazilian Grand Prix", circuit: "Interlagos", location: "São Paulo", date: "2026-11-08", laps: 4, hasLaps: true, hasLive: true, hasPrior: true },
];
const index = { asOf: "2026-12-01", calendar: [], teams: {}, races: [races[1], races[0]] } as unknown as SiteIndex;
const meta = { drivers: [
  { code: "NOR", name: "Lando Norris", color: "#FF8000" }, { code: "PIA", name: "Oscar Piastri", color: "#FF8000" },
  { code: "VER", name: "Max Verstappen", color: "#3671C6" }, { code: "HAD", name: "Isack Hadjar", color: "#3671C6" },
], laps: 4 } as unknown as RaceMeta;

const data: Debrief = {
  slug: "2026-21", year: 2026, round: 21, race: "Qatar Grand Prix",
  finish: [{ d: "VER", pos: 1, status: "Finished" }, { d: "NOR", pos: 2, status: "Finished" }, { d: "HAD", pos: 3, status: "Finished" }, { d: "PIA", pos: null, status: "Retired" }],
  podium: { source: "frozen", frozenAt: "2026-11-28T18:00:00Z", hits: 2, brier: 0.1, baseBrier: 0.12, rows: [
    { d: "NOR", grid: 1, p: 0.8, base: 0.6, finish: 2, status: "Finished" }, { d: "PIA", grid: 2, p: 0.7, base: 0.5, finish: null, status: "Retired" },
    { d: "VER", grid: 3, p: 0.6, base: 0.4, finish: 1, status: "Finished" }, { d: "HAD", grid: 4, p: 0.4, base: 0.3, finish: 3, status: "Finished" }] },
  live: { laps: [[1, "NOR", 0.5, 0.2], [2, "NOR", 0.45, 0.3], [3, "VER", 0.6, 0.6], [4, "VER", 0.9, 0.9]], winnerSince: 3, podiumSince: 4 },
  battles: { fights: 10, expected: 3.2, passes: 4, hi: [2, 3, 0.62], lo: [2, 7, 0.19], surprises: [{ t: "HAD", l: "PIA", lap: 3, p: 0.04, y: 1 }], held: [] },
  strategy: { laps: 4, usual: { seq: "M-H", share: 0.6, races: 5, stints: [2, 2] }, top: [{ d: "VER", finish: 1, seq: "M-H", pits: [3] }, { d: "NOR", finish: 2, seq: "S-H", pits: [2] }], onPlan: 1 },
  ratings: { quali: { calls: [{ a: "NOR", b: "PIA", p: 0.7, quicker: "PIA", gap: -0.12 }, { a: "HAD", b: "VER", p: 0.2, quicker: "VER", gap: -0.3 }], moves: { NOR: [0.3, 0.27], PIA: [0.1, 0.14] } } },
};

test("a recent race asks before it shows the result", () => {
  localStorage.clear();
  render(<DebriefView data={data} meta={meta} index={index} now={new Date("2026-12-01T12:00:00Z")} />);
  expect(screen.getByText("This page has the result")).toBeInTheDocument();
  expect(screen.queryByText("Before the start")).toBeNull();
  expect(screen.getByRole("link", { name: "Watch the replay first" })).toHaveAttribute("href", "#/replay/2026-21");
  fireEvent.click(screen.getByRole("button", { name: "Show the debrief" }));
  expect(screen.getByText("Before the start")).toBeInTheDocument();
});

test("sets every call against what happened", () => {
  render(<DebriefView data={data} meta={meta} index={index} now={new Date("2027-01-20T12:00:00Z")} />);
  expect(screen.getByLabelText("2 of our top 3 on the podium")).toBeInTheDocument();
  expect(screen.getByText(/Max Verstappen won from P3/)).toBeInTheDocument();
  expect(screen.getByText("Max Verstappen became the model's favourite on lap 3 and stayed there.", { exact: false })).toBeInTheDocument();
  expect(screen.getByText(/we expected about 3 passes within five laps\. 4 happened/)).toBeInTheDocument();
  expect(screen.getByText(/1 of the top 2 ran it/)).toBeInTheDocument();
  expect(screen.getByText(/picked the quicker teammate in 1 of 2 qualifying battles/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Previous.*Brazilian Grand Prix/ })).toHaveAttribute("href", "#/scorecard/2026-20");
});

test("a part with no data is left out", () => {
  const { battles, ratings, ...rest } = data;
  void battles; void ratings;
  render(<DebriefView data={rest} meta={meta} index={index} now={new Date("2027-01-20T12:00:00Z")} />);
  expect(screen.queryByText("Battles")).toBeNull();
  expect(screen.queryByText("Teammates")).toBeNull();
  expect(screen.getByText("Strategy")).toBeInTheDocument();
});

test("the home page keeps the last race's debrief a tap away after it's watched", () => {
  localStorage.setItem("ri.watched.2026-21", "1");
  const cal = [{ year: 2026, round: 22, race: "Abu Dhabi Grand Prix", location: "x", circuit: "Yas", sessions: { quali: null, sprint: null, race: "2026-12-06T13:00:00Z" } }];
  const st = weekendState(cal, races, null, new Date("2026-12-01T12:00:00Z"));
  expect(st.kind === "pre" && st.last?.slug).toBe("2026-21");
});
