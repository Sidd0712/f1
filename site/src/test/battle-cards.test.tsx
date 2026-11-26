import { fireEvent, render, screen } from "@testing-library/react";
import { BattleCards, headline, passWord } from "../views/BattleCards";
import type { BattleCard } from "../data";

const base = { pc: 8, pa: 7, gap: 1.7, tyres: [["S", 10], ["S", 10]] as [string, number][], hist: [5.7, 5.2, 4.0, 3.5, 2.8, 1.7], last: null };
const catchCard = (c: string, a: string, p: number, at: number | null): BattleCard =>
  ({ ...base, c, a, kind: "catch", p, raw: p, odds: [0.2, 0.4, p, 0.6, 0.66], at, closing: true, rate: 0.78, aged: 0 });
const passCard = (c: string, a: string, p: number): BattleCard => ({ ...base, c, a, gap: 0.4, kind: "pass", p, raw: p, odds: [p], at: null, closing: true, rate: 0.1, aged: 0 });
const five = [passCard("RUS", "HUL", 0.65), passCard("HAM", "LIN", 0.4), catchCard("GAS", "ALO", 0.53, 30), catchCard("COL", "LEC", 0.3, null), catchCard("HAD", "NOR", 0.01, null)];
const show = (props: Partial<Parameters<typeof BattleCards>[0]> = {}) =>
  render(<BattleCards cards={five} lap={27} stale={0} colors={{}} fallback={<p>old list</p>} {...props} />);

beforeEach(() => { localStorage.clear(); localStorage.setItem("battleOld", "0"); });

test("headline wording", () => {
  expect(passWord(0.1)).toBe("Unlikely");
  expect(headline(passCard("A", "B", 0.65))).toBe("Pass: Likely (~65%)");
  expect(headline(passCard("A", "B", 0.21))).toBe("Pass: Possible (~20%)");
  expect(headline(catchCard("A", "B", 0.53, 30))).toBe("Gets within 1 s by ~L30");
  expect(headline(catchCard("A", "B", 0.3, null))).toBe("Outside chance of 1 s");
  expect(headline(catchCard("A", "B", 0.1, null))).toBe("Not catching yet");
});

test("renders three cards then more", () => {
  show();
  expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "+2 more" }));
  expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(5);
});

test("pinned card goes first", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Pin GAS and ALO" }));
  expect(screen.getAllByRole("button", { expanded: false })[0]).toHaveAccessibleName(/GAS chasing/);
  expect(JSON.parse(localStorage.getItem("battlePins")!)).toEqual(["GAS-ALO"]);
});

test("paused hides forecasts", () => {
  const paused = five.map((c) => ({ c: c.c, a: c.a, pc: c.pc, pa: c.pa, gap: c.gap, kind: "paused" as const }));
  show({ cards: paused, paused: true });
  expect(screen.getByText("Safety Car – forecasts paused")).toBeInTheDocument();
  expect(screen.getAllByText("Forecast paused")).toHaveLength(3);
  expect(screen.getAllByText("1.7s").length).toBeGreaterThan(0);
});

test("stale feed marks cards", () => {
  show({ stale: 4 });
  expect(screen.getAllByText("as of L27")).toHaveLength(3);
});

test("old forecast is the default and one tap away", () => {
  localStorage.clear();
  show();
  expect(screen.getByText("old list")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use lap-by-lap model" }));
  expect(screen.queryByText("old list")).toBeNull();
  expect(localStorage.getItem("battleOld")).toBe("0");
  fireEvent.click(screen.getByRole("button", { name: "Switch to old" }));
  expect(screen.getByText("old list")).toBeInTheDocument();
  expect(localStorage.getItem("battleOld")).toBe("1");
});

test("tally line counts settled calls", () => {
  show({ tally: { hi: [4, 6], lo: [2, 11] } });
  expect(screen.getByText(/50%\+ chances happened 4 of 6/)).toBeInTheDocument();
});

test("last call note uses the kind of that call", () => {
  const c = { ...passCard("RUS", "HUL", 0.65), last: { lap: 22, p: 0.11, hit: true, kind: "catch" as const } };
  show({ cards: [c] });
  expect(screen.getByText("L22 said 11% within 1 s by L25 · happened ✓")).toBeInTheDocument();
});

test("safety car pause also hides the old forecast", () => {
  localStorage.clear();
  show({ paused: true });
  expect(screen.getByText("Safety Car – forecasts paused")).toBeInTheDocument();
  expect(screen.queryByText("old list")).toBeNull();
  expect(screen.getByRole("button", { name: "Use lap-by-lap model" })).toBeInTheDocument();
});
