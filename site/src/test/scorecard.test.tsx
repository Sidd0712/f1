import { fireEvent, render, screen, within } from "@testing-library/react";
import { ScorecardView, skill } from "../views/Scorecard";
import type { Scorecard, SiteIndex } from "../data";

const index = {
  asOf: "2026-11-30", calendar: [], teams: { "2026": { McLaren: { color: "#FF8000", accent: "#804000", drivers: ["NOR", "PIA"] } } },
  races: [{ slug: "2026-21", year: 2026, round: 21, race: "Qatar Grand Prix", circuit: "x", location: "x", date: "2026-11-15", laps: 57, hasLaps: true, hasLive: true, hasPrior: true }],
} as unknown as SiteIndex;

const race = (slug: string, round: number, name: string, date: string, extra: Partial<Scorecard["races"][0]> = {}) => ({
  slug, year: 2026, round, race: name, date, source: "backtest" as const, frozenAt: null,
  picks: [{ driver: "NOR", p: 0.71, finish: 1 }, { driver: "PIA", p: 0.6, finish: 2 }, { driver: "VER", p: 0.5, finish: 9 }],
  podium: [], hits: 2, brier: 0.08, baseBrier: 0.1, surprise: { driver: "ALO", p: 0.04, finish: 3 }, ...extra,
});

const data: Scorecard = {
  races: [race("2026-21", 21, "Qatar Grand Prix", "2026-11-15"), race("2026-22", 22, "Abu Dhabi Grand Prix", "2026-11-28", { source: "frozen", frozenAt: "2026-11-27T16:00:00Z", hits: 3, brier: 0.12, baseBrier: 0.1, surprise: null })],
  pending: [{ slug: "2027-01", year: 2027, round: 1, race: "Australian Grand Prix", frozenAt: "2027-03-14T07:00:00Z", picks: [{ driver: "NOR", p: 0.66 }] }],
  seasons: [{ year: 2026, races: 2, hits: 5, brier: 0.1, baseBrier: 0.1, frozen: 1 }, { year: 2025, races: 1, hits: 3, brier: 0.05, baseBrier: 0.1, frozen: 0 }],
  calibration: [{ lo: 0, hi: 0.05, predicted: 0.02, observed: 0.03, n: 300 }, { lo: 0.7, hi: 1, predicted: 0.8, observed: 0.78, n: 40 }],
};

const now = new Date("2026-11-30T12:00:00Z");

test("skill is the share of the grid baseline's error removed", () => {
  expect(skill(0.08, 0.1)).toBeCloseTo(0.2);
  expect(skill(0.1, 0)).toBe(0);
});

test("headline tiles pool seasons, and the season chips filter them", () => {
  render(<ScorecardView data={data} index={index} now={now} />);
  expect(screen.getByText("8 of 9 across 3 races")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "2025" }));
  expect(screen.getByText("3 of 3 across 1 race")).toBeInTheDocument();
  expect(screen.getByText("+50%")).toBeInTheDocument();
});

test("grades a race as a compact row, with odds and the replay one tap away", () => {
  render(<ScorecardView data={data} index={index} now={now} />);
  const row = screen.getByText("Qatar Grand Prix").closest("li")!;
  expect(within(row).getByLabelText("2 of 3 on the podium")).toHaveTextContent("2/3");
  expect(within(row).getByLabelText(/Our picks/)).toHaveAccessibleName("Our picks: NOR P1, PIA P2, VER P9");
  expect(within(row).queryByText("71%")).toBeNull();
  fireEvent.click(within(row).getByRole("button", { expanded: false }));
  expect(within(row).getByText("71%")).toBeInTheDocument();
  expect(within(row).getByText("ALO finished P3 from a 4% chance.")).toBeInTheDocument();
  expect(within(row).getByText("Our odds beat going by grid order.")).toBeInTheDocument();
  expect(within(row).getByRole("link", { name: "Watch the replay" })).toHaveAttribute("href", "#/replay/2026-21");
});

test("a race from the last week hides its result until asked", () => {
  render(<ScorecardView data={data} index={index} now={now} />);
  const row = screen.getByText("Abu Dhabi Grand Prix").closest("li")!;
  expect(within(row).queryByLabelText(/of 3 on the podium/)).toBeNull();
  expect(within(row).getByText(/Locked call/)).toBeInTheDocument();
  fireEvent.click(within(row).getByRole("button", { name: /Tap to show/ }));
  expect(within(row).getByLabelText("3 of 3 on the podium")).toBeInTheDocument();
  fireEvent.click(within(row).getByRole("button", { expanded: false }));
  expect(within(row).getByText("Grid order alone did better this time.")).toBeInTheDocument();
});

test("groups races under season headings when showing all seasons", () => {
  render(<ScorecardView data={data} index={index} now={now} />);
  expect(screen.getByRole("heading", { level: 3, name: /^2026/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "2026" }));
  expect(screen.queryByRole("heading", { level: 3, name: /^2026/ })).toBeNull();
});

test("shows the locked call for the next race before it is graded", () => {
  render(<ScorecardView data={data} index={index} now={now} />);
  expect(screen.getByText("Australian Grand Prix: our call")).toBeInTheDocument();
  expect(screen.getByText("66%")).toBeInTheDocument();
});

test("calibration has a table view of every bin", () => {
  render(<ScorecardView data={data} index={index} now={now} />);
  expect(screen.getByRole("img", { name: /Predicted podium chance/ })).toBeInTheDocument();
  expect(screen.getAllByRole("row")).toHaveLength(3);
});
