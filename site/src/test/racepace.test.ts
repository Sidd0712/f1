import { describe, expect, it } from "vitest";
import { racePace } from "../replay/racepace";
import type { Car, LapState } from "../data";

/** three cars: A leads, B loses 0.3 s a lap, C could lose only 0.1 s a lap but is stuck 0.8 s behind B */
function laps(n = 20, pitB = 0): Record<number, LapState> {
  const out: Record<number, LapState> = {};
  for (let k = 1; k <= n; k++) {
    const b = 2 + 0.3 * k + (pitB && k >= pitB ? 20 : 0);
    const c = Math.max(2 + 0.1 * k, b + 0.8);
    const cars: Car[] = [
      { d: "A", pos: 1, gap: null, lead: 0, cmp: "M", age: k, pit: false, out: false },
      { d: "B", pos: 2, gap: b, lead: b, cmp: "M", age: k, pit: k === pitB, out: false },
      { d: "C", pos: 3, gap: c - b, lead: c, cmp: "M", age: k, pit: false, out: false },
    ];
    out[k] = { sc: false, cars, battles: [], live: [] };
  }
  return out;
}

describe("race pace", () => {
  it("ranks drivers by their typical lap and compares with the finish", () => {
    const rows = racePace(laps(), { A: 1, B: 2, C: 3 });
    expect(rows.map((r) => r.d)[0]).toBe("A");
    expect(rows[0]).toMatchObject({ d: "A", gap: 0, paceRank: 1, vsPace: 0 });
    expect(rows.find((r) => r.d === "B")!.gap).toBeCloseTo(0.3);
  });
  it("leaves pit laps out", () => {
    const rows = racePace(laps(20, 10), { A: 1, B: 3, C: 2 });
    expect(rows.find((r) => r.d === "B")!.gap).toBeCloseTo(0.3);
  });
  it("says nothing about drivers with too few laps", () => {
    expect(racePace(laps(6), { A: 1, B: 2, C: 3 })).toEqual([]);
  });
});
