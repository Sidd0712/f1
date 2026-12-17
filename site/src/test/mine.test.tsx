import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { _resetMine, lineups, mineKind, readMine, setMine } from "../mine";
import { MinePicker } from "../components/MinePicker";
import type { SiteIndex } from "../data";

const index = { teams: { "2026": { Ferrari: { color: "#f00", accent: "#800", drivers: ["LEC", "HAM"] }, Haas: { color: "#999", accent: "#555", drivers: ["BEA", "OCO", "HIR"] } } } } as unknown as SiteIndex;

afterEach(() => { localStorage.clear(); _resetMine(); });

describe("your driver", () => {
  it("is kept on the device and read back", () => {
    setMine({ driver: "LEC", team: "Ferrari" });
    expect(readMine()).toEqual({ driver: "LEC", team: "Ferrari" });
    setMine(null);
    expect(readMine()).toBeNull();
  });
  it("tells the driver from a teammate", () => {
    const m = { driver: "LEC", team: "Ferrari" };
    expect(mineKind(m, "LEC")).toBe("driver");
    expect(mineKind(m, "HAM", "Ferrari")).toBe("team");
    expect(mineKind(m, "NOR", "McLaren")).toBeNull();
    expect(mineKind(null, "LEC")).toBeNull();
  });
  it("lists a page's own roster when it has one", () => {
    expect(lineups(index).find((t) => t.team === "Haas")!.drivers).toHaveLength(3);
    expect(lineups(index, [{ driver: "BEA", team: "Haas" }, { driver: "CAM", team: "Haas" }])).toEqual([{ team: "Haas", color: "#999", drivers: ["BEA", "CAM"] }]);
  });
  it("is picked from the sheet", () => {
    render(<MinePicker index={index} />);
    fireEvent.click(screen.getByRole("button", { name: /Pick your driver/ }));
    act(() => { fireEvent.click(screen.getByRole("button", { name: "HAM" })); });
    expect(readMine()).toEqual({ driver: "HAM", team: "Ferrari" });
    expect(screen.getByRole("button", { name: /Your driver HAM/ })).toBeInTheDocument();
  });
});
