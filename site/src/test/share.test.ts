import { gridFromCodes, takeText } from "../components/ShareTake";

const base = [{ driver: "ANT", team: "Mercedes", grid: 1 }, { driver: "NOR", team: "McLaren", grid: 2 }, { driver: "VER", team: "Red Bull Racing", grid: 3 }];

test("a shared link rebuilds the grid only for the same field", () => {
  expect(gridFromCodes("ver-ant-nor", base)?.map((e) => [e.driver, e.grid])).toEqual([["VER", 1], ["ANT", 2], ["NOR", 3]]);
  expect(gridFromCodes("VER-ANT", base)).toBeNull();
  expect(gridFromCodes("VER-ANT-ANT", base)).toBeNull();
  expect(gridFromCodes("VER-ANT-XXX", base)).toBeNull();
  expect(gridFromCodes(undefined, base)).toBeNull();
});

test("the take reads as one sentence for a group chat", () => {
  const preds = [{ driver: "VER", team: "", grid: 1, p: 0.81, baseline: 0.8 }, { driver: "ANT", team: "", grid: 2, p: 0.6, baseline: 0.7 }, { driver: "NOR", team: "", grid: 3, p: 0.5, baseline: 0.5 }];
  expect(takeText("Las Vegas Grand Prix", gridFromCodes("VER-ANT-NOR", base)!, preds)).toBe("My Las Vegas GP grid: P1 VER, P2 ANT, P3 NOR. Podium odds from it: VER 81%, ANT 60%, NOR 50%.");
});
