import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { callLink, callsFor, parseCallHash, saveFriend, saveMine, scoreCall } from "../weekend/picks";
import { PodiumCall } from "../weekend/PodiumCall";
import { League } from "../weekend/League";
import type { ScoredRace } from "../data";

afterEach(() => localStorage.clear());
const pred = (driver: string, p: number) => ({ driver, team: "T", grid: 1, p, baseline: p }) as never;

describe("podium calls", () => {
  it("scores 3 for the right place and 1 for the podium elsewhere", () => {
    expect(scoreCall(["NOR", "VER", "HAD"], ["NOR", "VER", "HAD"])).toEqual({ points: 9, exact: 3, on: 0 });
    expect(scoreCall(["VER", "NOR", "ANT"], ["NOR", "VER", "HAD"])).toEqual({ points: 2, exact: 0, on: 2 });
    expect(scoreCall(["NOR", "PIA", "ANT"], ["NOR", "VER", "HAD"]).points).toBe(3);
  });
  it("round-trips a friend's call through a link and refuses odd ones", () => {
    const url = callLink("2026-20", "Diego <b>", ["LEC", "HAM", "VER"]);
    const hash = url.slice(url.indexOf("#"));
    expect(parseCallHash(hash)).toEqual({ race: "2026-20", name: "Diego b", call: ["LEC", "HAM", "VER"] });
    expect(parseCallHash("#/scorecard/call/2026-20/X/LEC-LEC-VER")).toBeNull();
    expect(parseCallHash("#/scorecard/call/2026-20/X/LEC-HAM")).toBeNull();
  });
  it("is made by tapping three drivers and saved on the device", () => {
    render(<PodiumCall race="2026-20" raceName="Brazilian Grand Prix" preds={[pred("ANT", 0.8), pred("NOR", 0.6), pred("LEC", 0.5), pred("VER", 0.3)]} colors={{}} name={(c) => c} lockAt="2026-11-08T17:00:00Z" now={new Date("2026-11-07T12:00:00Z")} />);
    for (const d of ["NOR", "VER", "ANT"]) fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${d}`) }));
    expect(callsFor("2026-20").mine).toEqual(["NOR", "VER", "ANT"]);
    expect(screen.getByRole("button", { name: "Send to friends" })).toBeInTheDocument();
  });
  it("locks at lights out", () => {
    saveMine("2026-20", ["NOR", "VER", "ANT"]);
    render(<PodiumCall race="2026-20" raceName="Brazilian Grand Prix" preds={[pred("ANT", 0.8)]} colors={{}} name={(c) => c} lockAt="2026-11-08T17:00:00Z" now={new Date("2026-11-08T18:00:00Z")} />);
    expect(screen.getByText(/Locked at lights out/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Drivers/ })).toBeNull();
  });
  it("ranks you, friends and the model in a league", () => {
    saveMine("2026-20", ["NOR", "VER", "HAD"]);
    saveFriend("2026-20", "Diego", ["LEC", "HAM", "VER"]);
    const race = { slug: "2026-20", year: 2026, round: 20, race: "Brazilian Grand Prix", picks: [{ driver: "ANT", p: 0.8, finish: 5 }, { driver: "NOR", p: 0.7, finish: 1 }, { driver: "LAW", p: 0.3, finish: 7 }], podium: [{ driver: "NOR", finish: 1 }, { driver: "VER", finish: 2 }, { driver: "HAD", finish: 3 }] } as unknown as ScoredRace;
    render(<League races={[race]} hidden={() => false} color={() => () => "#888"} />);
    const rows = screen.getAllByRole("listitem").slice(0, 3).map((li) => li.textContent);
    expect(rows[0]).toMatch(/You.*9/);
    expect(rows.some((t) => /Undercut.*1$/.test(t ?? ""))).toBe(true);
  });
});
