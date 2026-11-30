import { fireEvent, render, screen } from "@testing-library/react";
import { MyBattles, pairView } from "../views/MyBattles";
import type { Car, LapState } from "../data";

const car = (d: string, pos: number, lead: number): Car => ({ d, pos, gap: null, lead, cmp: "H", age: 5, pit: false, out: false });
const lapAt = (ham: number): LapState => ({ sc: false, battles: [], live: [], cars: [car("RUS", 1, 0), car("VER", 2, 2), car("HAM", 3, ham)] });
const laps = { 1: lapAt(9), 2: lapAt(8.5), 3: lapAt(8), 4: lapAt(7.5) };
const drivers = ["RUS", "VER", "HAM"].map((code) => ({ code, number: "", name: code, team: "", color: "#fff" }));
const show = () => render(<MyBattles laps={laps} lap={4} total={57} drivers={drivers} colors={{}} cards={[]} />);

beforeEach(() => localStorage.clear());

test("pair view: gap, closing rate and projected lap for any two drivers", () => {
  const v = pairView(laps, 4, "HAM", "RUS")!;
  expect(v.gap).toBeCloseTo(7.5);
  expect(v.rate).toBeCloseTo(0.5);
  expect(v.within1).toBe(4 + 13);
  expect(v.hist).toEqual([9, 8.5, 8, 7.5]);
});

test("pair view: not closing has no projection", () => {
  expect(pairView(laps, 4, "VER", "RUS")!.within1).toBeNull();
});

test("pair view: projection past the flag says the race runs out", () => {
  expect(pairView(laps, 4, "HAM", "RUS", 10)!.runsOut).toBe(true);
  expect(pairView(laps, 4, "HAM", "RUS", 57)!.runsOut).toBe(false);
});

test("pick two drivers, pin, survives reload, remove", () => {
  const { unmount } = show();
  fireEvent.change(screen.getByLabelText("Chaser"), { target: { value: "HAM" } });
  fireEvent.change(screen.getByLabelText("Car ahead"), { target: { value: "RUS" } });
  fireEvent.click(screen.getByRole("button", { name: "Pin battle" }));
  expect(screen.getByText(/Within 1 s by ~L17 at this rate/)).toBeInTheDocument();
  unmount();
  show();
  expect(screen.getByText("7.5s")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove HAM and RUS" }));
  expect(screen.queryByText("7.5s")).toBeNull();
  expect(JSON.parse(localStorage.getItem("myBattles")!)).toEqual([]);
});
