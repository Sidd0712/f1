import { fireEvent, render, screen } from "@testing-library/react";
import { YourCall } from "../weekend/YourCall";
import { YouVsUs } from "../weekend/YouVsUs";
import { grade, readPicks, savePick } from "../weekend/picks";
import type { CalendarEntry, ScoredRace } from "../data";
import type { Pred } from "../model/podium";

const race: CalendarEntry = { year: 2027, round: 1, race: "Bahrain Grand Prix", location: "Sakhir", circuit: "Bahrain International Circuit", sessions: { quali: "2027-03-13T16:00:00Z", sprint: null, race: "2027-03-14T15:00:00Z" } };
const pred = (driver: string, p: number, grid: number) => ({ driver, team: "T", grid, p, baseline: 0.3 }) as unknown as Pred;
const preds = [pred("ANT", 0.8, 1), pred("NOR", 0.6, 2), pred("LEC", 0.5, 3), pred("VER", 0.3, 4)];
const colors = { ANT: { color: "#0ff" }, NOR: { color: "#f80" }, LEC: { color: "#f00" }, VER: { color: "#36c" } };
const before = new Date("2027-03-12T12:00:00Z");

beforeEach(() => localStorage.clear());

test("filling three slots saves the call with ours beside it", () => {
  render(<YourCall race={race} preds={preds} colors={colors} now={before} name={(c) => c} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Your P1" }), { target: { value: "VER" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Your P2" }), { target: { value: "ANT" } });
  expect(readPicks()["2027-01"]).toBeUndefined();
  fireEvent.change(screen.getByRole("combobox", { name: "Your P3" }), { target: { value: "NOR" } });
  expect(readPicks()["2027-01"]).toMatchObject({ mine: ["VER", "ANT", "NOR"], model: ["ANT", "NOR", "LEC"] });
  expect(screen.getByText("2 in common.")).toBeInTheDocument();
});

test("a driver can only hold one slot", () => {
  render(<YourCall race={race} preds={preds} colors={colors} now={before} name={(c) => c} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Your P1" }), { target: { value: "ANT" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Your P2" }), { target: { value: "ANT" } });
  expect((screen.getByRole("combobox", { name: "Your P1" }) as HTMLSelectElement).value).toBe("");
});

test("after lights out the call is read-only", () => {
  savePick({ slug: "2027-01", race: race.race, mine: ["VER", "ANT", "NOR"], model: [], at: "" });
  render(<YourCall race={race} preds={preds} colors={colors} now={new Date("2027-03-14T15:01:00Z")} name={(c) => c} />);
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByText(/Locked at lights out/)).toBeInTheDocument();
  expect(screen.getByText("VER")).toBeInTheDocument();
});

const scored = (slug: string, round: number, podium: string[], hits: number): ScoredRace => ({
  slug, year: 2026, round, race: `R${round} GP`, date: null, source: "backtest", frozenAt: null, hits, brier: 0, baseBrier: 0, surprise: null,
  picks: [{ driver: "ANT", p: 0.8, finish: 5 }],
  podium: podium.map((d, i) => ({ driver: d, p: 0.5, finish: i + 1, grid: i + 1 })),
});

test("grading counts your podium hits against ours, race by race", () => {
  const races = [scored("2026-01", 1, ["RUS", "ANT", "HAD"], 2), scored("2026-02", 2, ["ANT", "RUS", "HAM"], 3), scored("2026-03", 3, ["VER", "NOR", "LEC"], 0)];
  savePick({ slug: "2026-01", race: "R1 GP", mine: ["RUS", "VER", "NOR"], model: [], at: "" });
  savePick({ slug: "2026-03", race: "R3 GP", mine: ["VER", "NOR", "PIA"], model: [], at: "" });
  const g = grade(readPicks(), races);
  expect(g.map((r) => [r.slug, r.you, r.us])).toEqual([["2026-03", 2, 0], ["2026-01", 1, 2]]);
  render(<YouVsUs races={races} color={() => "#888"} />);
  expect(screen.getByLabelText("You 3, Undercut 2, over 2 races")).toBeInTheDocument();
  expect(screen.getByText(/You lead by 1/)).toBeInTheDocument();
});

test("no calls, no panel", () => {
  const { container } = render(<YouVsUs races={[scored("2026-01", 1, ["RUS", "ANT", "HAD"], 2)]} color={() => "#888"} />);
  expect(container).toBeEmptyDOMElement();
});
