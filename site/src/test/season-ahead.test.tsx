import { fireEvent, render, screen, within } from "@testing-library/react";
import bundle from "./fixtures/podium_bundle.json";
import { PodiumModel } from "../model/podium";
import type { CalendarEntry, PodiumBundle, RaceEntry, SiteIndex } from "../data";
import { nextRace } from "../data";
import { FALLBACK, fullCalendar } from "../season/calendar";
import { aheadYear, basisFor, expectedPodiums, seasonCalls, testingPhase } from "../season/forecast";
import { markWatched, weekendState } from "../weekend/state";
import { forecaster } from "../season/pace";
import { Season } from "../views/Season";
import { GridLab } from "../views/GridLab";
import { Weekend } from "../views/Weekend";

const model = new PodiumModel(bundle as unknown as PodiumBundle);
const abuDhabi: CalendarEntry = { year: 2026, round: 23, race: "Abu Dhabi Grand Prix", location: "Abu Dhabi", circuitId: "yas_marina", circuit: "Yas Marina Circuit", sessions: { quali: "2026-12-05T14:00:00Z", sprint: null, race: "2026-12-06T13:00:00Z" } };
const lastRace = { slug: "2026-23", year: 2026, round: 23, race: "Abu Dhabi Grand Prix", circuit: "Yas Marina Circuit", location: "Abu Dhabi", date: "2026-12-06", laps: 58, hasLaps: true, hasLive: true, hasPrior: true } as RaceEntry;
const index: SiteIndex = { asOf: "2026-12-14", teams: {}, races: [lastRace], calendar: [abuDhabi] };
const december = new Date("2026-12-15T12:00:00Z");

beforeEach(() => { localStorage.clear(); window.location.hash = ""; });

test("the built-in 2027 calendar fills in only seasons the export doesn't carry", () => {
  expect(fullCalendar([abuDhabi]).filter((c) => c.year === 2027)).toHaveLength(24);
  const exported = { ...FALLBACK[0], sessions: { quali: "2027-03-13T15:00:00Z", sprint: null, race: "2027-03-14T15:00:00Z" } };
  expect(fullCalendar([abuDhabi, exported]).filter((c) => c.year === 2027)).toEqual([exported]);
});

test("next race crosses into the new season by date, not by round number", () => {
  const cal = fullCalendar([abuDhabi]);
  expect(nextRace(cal, new Date("2026-12-01T00:00:00Z"))).toMatchObject({ year: 2026, round: 23 });
  expect(nextRace(cal, december)).toMatchObject({ year: 2027, round: 1 });
  // a day-only race date still counts as upcoming on race day itself
  expect(nextRace(cal, new Date("2027-03-14T20:00:00Z"))).toMatchObject({ year: 2027, round: 1 });
  expect(aheadYear(cal, december)).toBe(2027);
});

test("every future race is a low-confidence call until its grid is set", () => {
  const cal = fullCalendar([abuDhabi]);
  const calls = seasonCalls(forecaster(model, null), cal, 2027, null, december);
  expect(calls).toHaveLength(24);
  expect(calls.every((c) => c.basis === "form")).toBe(true);
  expect(calls.every((c) => c.top.length === 3)).toBe(true);
  const grid = { year: 2027, round: 1, grid: model.projectedGrid() };
  expect(basisFor(cal.find((c) => c.year === 2027)!, grid, december)).toBe("grid");
  expect(basisFor(abuDhabi, null, december)).toBe("done");
  expect(calls.filter((c) => c.atRisk).map((c) => c.race.location)).toEqual(["Sakhir", "Jeddah", "Lusail", "Abu Dhabi"]);
});

test("expected podiums add up to three per race left", () => {
  const calls = seasonCalls(forecaster(model, null), fullCalendar([abuDhabi]), 2027, null, december);
  const total = expectedPodiums(calls).reduce((a, d) => a + d.podiums, 0);
  expect(total).toBeCloseTo(72, 6);
});

test("testing countdown", () => {
  expect(testingPhase(2027, december)).toMatchObject({ kind: "before", days: 71, place: "Bahrain" });
  expect(testingPhase(2027, new Date("2027-02-25T10:00:00Z")).kind).toBe("testing");
  expect(testingPhase(2027, new Date("2027-03-01T10:00:00Z")).kind).toBe("after");
});

test("between seasons the weekend stays on the wrap until the new season is a month out", () => {
  markWatched("2026-23");
  const cal = fullCalendar([abuDhabi]);
  expect(weekendState(cal, [lastRace], null, december).kind).toBe("done");
  expect(weekendState(cal, [lastRace], null, new Date("2027-02-20T00:00:00Z"))).toMatchObject({ kind: "pre", next: { year: 2027, round: 1 } });
});

test("season page lists all 24 rounds, saying low confidence once", () => {
  render(<Season index={index} model={model} now={december} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2027");
  const cards = screen.getAllByTestId("race-card");
  expect(cards).toHaveLength(24);
  // every call rests on the same form, so the rows drop the tag and the intro says it once
  expect(within(cards[0]).queryByText(/Low confidence/)).toBeNull();
  expect(screen.getByText(/every call is low confidence for now/)).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Testing" })).toBeNull();
  expect(within(cards[0]).getByRole("link", { name: "Build a grid for the Bahrain Grand Prix" })).toHaveAttribute("href", "#/lab/grid/2027-1");
  expect(screen.getByText(/Testing starts in Bahrain/)).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Car performance" })).toBeInTheDocument();
});

test("grid lab: place a driver, and the grid is kept for that race", () => {
  const { unmount } = render(<GridLab index={index} model={model} now={december} pick="2027-9" />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Grid Lab");
  expect((screen.getByLabelText("Race") as HTMLSelectElement).value).toBe("2027-9");
  const back = model.projectedGrid().slice(-1)[0].driver;
  fireEvent.change(screen.getByLabelText("Driver"), { target: { value: back } });
  fireEvent.change(screen.getByLabelText("Slot"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Place" }));
  const first = () => screen.getAllByRole("button", { name: /^P\d+ / })[0].getAttribute("data-code");
  expect(first()).toBe(back);
  expect(screen.getByText("3.00 podium places")).toBeInTheDocument();
  unmount();
  render(<GridLab index={index} model={model} now={december} pick="2027-9" />);
  expect(first()).toBe(back);
  fireEvent.click(screen.getByRole("button", { name: "Projected" }));
  expect(first()).toBe(model.projectedGrid()[0].driver);
});

test("grid lab reverse preset puts the back of the grid on pole", () => {
  render(<GridLab index={index} model={model} now={december} pick="2027-1" />);
  fireEvent.click(screen.getByRole("button", { name: "Reverse" }));
  const g = model.projectedGrid();
  expect(screen.getAllByRole("button", { name: /^P\d+ / })[0].getAttribute("data-code")).toBe(g[g.length - 1].driver);
});

test("this weekend's grid is look-only and points to Grid Lab", () => {
  markWatched("2026-20");
  const idx: SiteIndex = { ...index, races: [{ ...lastRace, slug: "2026-20", round: 20 }], calendar: [abuDhabi] };
  render(<Weekend index={idx} model={model} now={new Date("2026-12-01T00:00:00Z")} />);
  const slots = screen.getAllByRole("button", { name: /^P\d+ / });
  const a = slots[0].getAttribute("data-code");
  fireEvent.click(slots[0]);
  fireEvent.click(slots[3]);
  expect(screen.getAllByRole("button", { name: /^P\d+ / })[0].getAttribute("data-code")).toBe(a);
  expect(screen.getByRole("link", { name: "Build your own grid" })).toHaveAttribute("href", "#/lab/grid/2026-23");
});

test("grid lab survives the model arriving after the page opens, with no race picked", () => {
  const { rerender } = render(<GridLab index={index} model={null} now={december} />);
  expect(screen.getByText(/Loading the podium model/)).toBeInTheDocument();
  rerender(<GridLab index={index} model={model} now={december} />);
  expect(screen.getAllByRole("button", { name: /^P\d+ / })).toHaveLength(22);
  expect((screen.getByLabelText("Race") as HTMLSelectElement).value).toBe("2027-1");
});

test("the season page survives the model arriving after the page opens", () => {
  const { rerender } = render(<Season index={index} model={null} now={december} />);
  rerender(<Season index={index} model={model} now={december} />);
  expect(screen.getByRole("heading", { level: 1, name: "2027" })).toBeInTheDocument();
});
