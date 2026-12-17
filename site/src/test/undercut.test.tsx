import { describe, expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { undercutMargins, type Tyres } from "../strategy";
import { UndercutCalc, verdict } from "../views/UndercutCalc";

const curve = (k: number): [number, number][] => [[5, 5 * k], [10, 10 * k], [20, 20 * k], [30, 30 * k]];
const t: Tyres = {
  fuel: 0.06, races: 5, stints: 60,
  compounds: {
    S: { perLap: 0.1, offset: 0, stints: 20, maxAge: 30, curve: curve(0.1) },
    M: { perLap: 0.05, offset: 0.4, stints: 20, maxAge: 30, curve: curve(0.05) },
    H: { perLap: 0.03, offset: 0.8, stints: 20, maxAge: 40, curve: curve(0.03) },
  },
};

describe("undercut", () => {
  it("adds up the new-tyre gain lap by lap, less the gap", () => {
    // medium at 20 laps vs new medium: 0.05*(20+k) - 0.05*k = 1.0 s a lap
    const m = undercutMargins(t, { gap: 1.5, on: "M", age: 20, to: "M", maxLaps: 3 });
    expect(m.map((v) => +v.toFixed(2))).toEqual([-0.5, 0.5, 1.5]);
  });
  it("counts a harder tyre's slower start against you", () => {
    const m = undercutMargins(t, { gap: 0, on: "M", age: 10, to: "H", maxLaps: 1 });
    expect(+m[0].toFixed(2)).toBe(+(0.4 + 0.55 - (0.8 + 0.03)).toFixed(2));
  });
  it("keeps wearing past the oldest stint on record", () => {
    const a = undercutMargins(t, { gap: 0, on: "M", age: 40, to: "M", maxLaps: 1 })[0];
    expect(a).toBeCloseTo(0.05 * 41 - 0.05, 5);
  });
  it("says when it works in plain words", () => {
    expect(verdict([0.2, 1])).toBe("It works even if they react next lap.");
    expect(verdict([-0.5, 0.5])).toBe("It works if they stay out 2 laps or more.");
    expect(verdict([-2, -1])).toMatch(/doesn't work within 2 laps/);
  });
  it("updates as the gap changes", () => {
    render(<UndercutCalc t={t} place="Melbourne" />);
    const v = screen.getByText(/It works|doesn't work/);
    const before = v.textContent;
    fireEvent.change(screen.getByLabelText("Gap to the car ahead, seconds"), { target: { value: "0.2" } });
    expect(screen.getByText(/It works|doesn't work/).textContent).not.toBe(before);
  });
});
