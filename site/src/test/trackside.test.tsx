import { fireEvent, render, screen, within } from "@testing-library/react";
import type { LapState, PitsFile, PoleLap, RaceMeta, SiteIndex, StewardsFile } from "../data";
import { gapAxis, gapSheet, gapTo, signed } from "../replay/gaps";
import { SYSTEMS, score, systemsFor, type SeasonRaces } from "../season/scoring";
import { offence, rates, rowsOf, verdict } from "../season/stewards";
import { GapSheetView } from "../views/GapSheet";
import { PitCrewsView } from "../views/PitCrews";
import { LEAST, PoleLapView, poleLine, zones } from "../views/PoleLap";
import { RaceStewardsView, StewardsView } from "../views/Stewards";
import { TrafficView } from "../views/Traffic";

const NOW = new Date("2026-06-20T12:00:00Z");
const entry = (slug: string, race: string, date: string, location = "spa") => ({ slug, year: Number(slug.slice(0, 4)), round: Number(slug.slice(5)), race, circuit: race, location, date, laps: 50, hasLaps: true, hasLive: false, hasPrior: false });
const index: SiteIndex = {
  asOf: "2026-06-20", races: [entry("2025-01", "Belgian Grand Prix", "2025-07-27"), entry("2026-01", "Australian Grand Prix", "2026-03-08", "albert_park")],
  calendar: [{ year: 2026, round: 2, race: "Spanish Grand Prix", location: "Barcelona", circuit: "Barcelona", sessions: { quali: null, sprint: null, race: "2026-06-14T13:00:00Z" } }],
  teams: { 2025: { McLaren: { color: "#ff8000", accent: "#fff", drivers: ["NOR", "PIA"] }, "Red Bull": { color: "#1e5bc6", accent: "#fff", drivers: ["VER"] } } } };
const names = { NOR: "Lando Norris", PIA: "Oscar Piastri", VER: "Max Verstappen" };

// ---- gaps
const lap = (cars: [string, number, boolean?][], sc = false): LapState => ({ sc, battles: [], live: [], cars: cars.map(([d, lead, pit], i) => ({ d, pos: i + 1, gap: null, lead, cmp: null, age: null, pit: !!pit, out: false })) });
const laps = { 1: lap([["NOR", 0], ["VER", 1.5], ["PIA", 4]]), 2: lap([["VER", 0], ["NOR", 0.8], ["PIA", 24, true]], true) };

test("gaps can be read against the leader or any driver", () => {
  const s = gapSheet(["NOR", "VER", "PIA"], laps, 2);
  expect(gapTo(s, "VER", "", 1)).toBe(-1.5);
  expect(gapTo(s, "NOR", "VER", 1)).toBe(1.5);
  expect(gapTo(s, "PIA", "NOR", 2)).toBe(-23.2);
  expect([...s.pits.get("PIA")!]).toEqual([2]);
  expect(s.laps).toEqual([1, 2]);
  expect([signed(-1.25), signed(0.02), signed(3)]).toEqual(["−1.3", "0.0", "+3.0"]);
});

test("one long stop does not flatten the gap chart", () => {
  const vals = [...Array(199).fill(-8), -300];
  expect(gapAxis([{ code: "A", name: "A", color: "#fff", vals }] as never).min).toBeGreaterThan(-20);
});

test("the lap sheet lists every driver on every lap, against whoever you pick", () => {
  const meta = { grid: ["NOR", "VER", "PIA"], laps: 2, drivers: ["NOR", "VER", "PIA"].map((code) => ({ code, number: "1", name: code, team: "T", color: "#fff" })) } as unknown as RaceMeta;
  render(<GapSheetView meta={meta} laps={laps} order={["VER", "NOR", "PIA"]} on={new Set(["VER", "NOR"])} toggle={() => {}} name={(c) => names[c as "NOR"]} dash={new Set()} />);
  fireEvent.click(screen.getByRole("button", { name: "Every driver, every lap" }));
  const row = () => within(screen.getAllByRole("row")[1]).getAllByRole("cell").map((c) => c.textContent);
  expect(row()).toEqual(["1.5", "Leader", "4.0"]);
  fireEvent.change(screen.getByLabelText("Measure gaps against"), { target: { value: "VER" } });
  expect(row()).toEqual(["0.0", "+1.5", "−2.5"]);
});

// ---- points race
test("points lost to retirements can be handed back, when the season's file has them", () => {
  const d = (name: string, pts: number[], back?: number[]) => ({ name, team: "T", color: "#fff", pos: pts.map(() => null), pts, ...(back && { back }) });
  const s: SeasonRaces = { races: [["1", "One"], ["2", "Two"]], drivers: { AAA: d("Ann", [25, 0], [0, 20.5]), BBB: d("Bea", [18, 25]) } };
  const dnf = SYSTEMS.find((x) => x.back)!;
  expect(systemsFor(s)).toContain(dnf);
  expect(score(s, dnf).map((r) => [r.code, r.total])).toEqual([["AAA", 45.5], ["BBB", 43]]);
  expect(systemsFor({ ...s, drivers: { BBB: s.drivers.BBB } })).not.toContain(dnf);
});

// ---- stewards
const stewards: StewardsFile = { names, races: {
  "2025-01": { deleted: [[4, 12], [9, 3]], rows: [
    [3, 4, ["NOR", "PIA"], "CAUSING A COLLISION", "penalty", { PIA: "10s" }], [9, null, ["VER"], "CAUSING A COLLISION", "clear", {}], [12, 1, ["VER"], "CAUSING A COLLISION", "later", {}],
    ...[1, 2, 3].map((n) => [20 + n, 1, ["VER"], "CAUSING A COLLISION", "clear", {}] as StewardsFile["races"][string]["rows"][number])] },
  "2026-02": { deleted: [], rows: [[5, 1, ["NOR"], "TRACK LIMITS", "penalty", { NOR: "5s" }]] } } };

test("incidents still without a decision stay out of the percentages", () => {
  const rows = rowsOf("2025-01", stewards.races["2025-01"]);
  expect(rates(rows)).toEqual([{ what: "Causing a collision", pen: 1, decided: 5, seen: 6 }]);
  expect(rows.slice(0, 3).map(verdict)).toEqual(["10 s for PIA", "No penalty", "Decided after the race"]);
  expect([offence("LEAVING THE TRACK AND GAINING AN ADVANTAGE"), offence("SOMETHING NEW"), offence(null)]).toEqual(["Leaving the track for an advantage", "Something new", null]);
});

test("the stewards' record can be searched, and holds back a race you may not have seen", () => {
  render(<StewardsView data={stewards} index={index} now={NOW} />);
  expect(screen.getByText("1 of 5 collisions they ruled on were punished.")).toBeInTheDocument();
  expect(screen.getByText("6 incidents")).toBeInTheDocument(); // not Barcelona's, six days ago
  expect(screen.getByText("Spa-Francorchamps, Turn 4")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Driver"), { target: { value: "PIA" } });
  expect(screen.getByText("1 incident")).toBeInTheDocument();
  expect(screen.getByText("Lando Norris and Oscar Piastri").closest("a")).toHaveAttribute("href", "#/scorecard/2025-01");
});

test("a race's debrief shows what its stewards decided", () => {
  render(<RaceStewardsView slug="2025-01" race={stewards.races["2025-01"]} name={(c) => names[c as "NOR"]} />);
  expect(screen.getByText("6 incidents looked at, 1 penalty given during the race. 15 laps deleted for track limits.")).toBeInTheDocument();
});

// ---- pit crews
test("crews within a tenth share first place", () => {
  const t = (team: string, drivers: string[], mid: number) => ({ team, drivers, n: 40, mid, lo: mid - 0.2, hi: mid + 0.4, slow: 3, best: 1.9 });
  const pits: PitsFile = { names, seasons: { 2025: { races: 24, timed: 22, best: [[1.9, "NOR", "McLaren", "2025-01", 21]], teams: [t("McLaren", ["NOR"], 2.3), t("Red Bull Racing", ["VER"], 2.35), t("Alpine", ["GAS"], 2.9)] } } };
  render(<PitCrewsView data={pits} index={index} now={NOW} />);
  expect(screen.getByText(/had the quickest usual stop in 2025/).textContent).toBe("McLaren and Red Bull had the quickest usual stop in 2025: 2.3 seconds.");
  expect(screen.getByText(/for 2 of 24 races entirely/)).toBeInTheDocument();
  expect(screen.getByText("Belgian GP, lap 21")).toBeInTheDocument();
});

// ---- pole
const n = 21, ramp = Array.from({ length: n }, (_, i) => i);
const pole: PoleLap = { slug: "2025-01", who: ["NOR", "VER"], name: ["Lando Norris", "Max Verstappen"], team: ["McLaren", "Red Bull Racing"], time: [100, 100.2], sec: [0.3, 0.1, -0.2], lines: [7, 14], km: 7, x: ramp.map((i) => i * 50), y: ramp.map((i) => i * 20), gap: ramp.map((i) => (i <= 10 ? i * 0.04 : 0.4 - (i - 10) * 0.02)), v: [ramp.map(() => 300), ramp.map(() => 290)], fade: [] };

test("the pole map colours a stretch only when it moved more than the data can be wrong by", () => {
  const z = zones(pole.gap);
  expect(z).toHaveLength(10);
  expect(z[0]).toEqual({ from: 0, to: 2, d: 0.08 });
  expect(z[9].d).toBe(-0.04);
  expect(zones(ramp.map(() => 0.01)).every((x) => Math.abs(x.d) < LEAST)).toBe(true);
});

test("the pole lap says where the time came from", () => {
  expect(poleLine(pole, "Norris", "Verstappen")).toBe("Norris made 0.300 s in the first sector and gave 0.200 s back in the final one.");
  expect(poleLine({ ...pole, sec: [0.1, 0.05, 0.05] }, "Norris", "Verstappen")).toMatch(/quicker in every sector, most of all the first one/);
  expect(poleLine({ ...pole, sec: [0.2, 0.01, -0.01] }, "Norris", "Verstappen")).toBe("Norris made most of it in the first sector: 0.200 s.");
  expect(poleLine({ ...pole, time: [100, 100] }, "Norris", "Verstappen")).toMatch(/same time to the thousandth/);
  render(<PoleLapView laps={[pole]} index={index} />);
  expect(screen.getByRole("heading", { name: "Lando Norris beat Max Verstappen by 0.200 s" })).toBeInTheDocument();
  expect(screen.queryByText(/battery/)).toBeNull();
});

// ---- traffic
test("the cost of following shows only when it is clear of zero", () => {
  const c = (cost: number, half: number) => ({ cost, lo: cost - half, hi: cost + half, years: [2023, 2025] });
  const { rerender } = render(<TrafficView all={{ spa: { old: c(0.6, 0.2) } }} id="spa" />);
  expect(screen.getByText("0.6 s")).toBeInTheDocument();
  rerender(<TrafficView all={{ spa: { old: c(0.1, 0.3), new: { ...c(0.5, 0.2), years: [2026] } } }} id="spa" />);
  expect(screen.getByText("0.5 s")).toBeInTheDocument();
  expect(screen.getByText(/^2026, against the same driver/)).toBeInTheDocument();
  rerender(<TrafficView all={{ spa: { old: c(0.1, 0.3) } }} id="spa" />);
  expect(screen.queryByText("The cost of following")).toBeNull();
});
