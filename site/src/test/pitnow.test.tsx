import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { pitLoss, rejoin, SC_SHARE } from "../replay/pitnow";
import { likelyStopper, PitNow } from "../views/PitNow";
import type { Car } from "../data";

const car = (d: string, pos: number, lead: number, age = 10, extra: Partial<Car> = {}): Car => ({ d, pos, gap: null, lead, cmp: "M", age, pit: false, out: false, ...extra });
const field = [car("AAA", 1, 0), car("BBB", 2, 3), car("CCC", 3, 9, 18), car("DDD", 4, 20), car("EEE", 5, 33), car("FFF", 6, 40)];

describe("rejoin", () => {
  it("drops the driver behind every car within the stop's cost", () => {
    const r = rejoin(field, "CCC", 22, false)!;
    expect(r.from).toBe(3);
    expect(r.to).toBe(4); // 9 + 22 = 31: DDD at 20 goes by, EEE at 33 stays behind
    expect(r.ahead).toMatchObject({ d: "DDD" });
    expect(r.ahead!.gap).toBeCloseTo(11);
    expect(r.behind).toMatchObject({ d: "EEE" });
    expect(r.passedBy).toEqual(["DDD"]);
  });
  it("costs less under a safety car", () => {
    const r = rejoin(field, "CCC", 22, true)!;
    expect(r.loss).toBeCloseTo(22 * SC_SHARE);
    expect(r.to).toBe(4);
  });
  it("gives a range for a quick or slow stop", () => {
    expect(rejoin(field, "BBB", 28, false)!.range).toEqual([4, 5]);
    expect(rejoin(field, "CCC", 5, false)!.range).toEqual([3, 3]);
  });
  it("ignores cars that are out and unknown drivers", () => {
    expect(rejoin([...field, car("ZZZ", 7, 12, 1, { out: true })], "CCC", 22, false)!.to).toBe(4);
    expect(rejoin(field, "XXX", 22, false)).toBeNull();
  });
  it("knows what a stop costs at measured circuits and falls back elsewhere", () => {
    expect(pitLoss("Silverstone Circuit").measured).toBe(true);
    expect(pitLoss("Nowhere Ring")).toMatchObject({ measured: false, n: 0 });
  });
});

describe("PitNow", () => {
  it("picks the oldest tyres in the top ten first", () => {
    expect(likelyStopper(field)).toBe("CCC");
  });
  it("says where the driver would come out", () => {
    render(<PitNow cars={field} circuit="Silverstone Circuit" lap={20} last={52} sc={false} colors={{}} />);
    expect(screen.getByText(/If CCC pitted at the end of lap 20/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "CCC" })).toHaveAttribute("aria-checked", "true");
  });
  it("skips a driver who has just stopped", () => {
    const f = field.map((c) => (c.d === "CCC" ? { ...c, pit: true } : c));
    render(<PitNow cars={f} circuit="Silverstone Circuit" lap={20} last={52} sc={false} colors={{}} />);
    expect(screen.getByRole("radio", { name: "AAA" })).toHaveAttribute("aria-checked", "true");
  });
});
