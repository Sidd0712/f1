import { describe, expect, it, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { RivalsView } from "../views/Rivals";
import type { Rivals, SiteIndex } from "../data";

const index = { teams: { "2026": { McLaren: { color: "#FF8000", accent: "#804000", drivers: ["NOR", "PIA"] } } } } as unknown as SiteIndex;
const data: Rivals = {
  names: { NOR: "Lando Norris", PIA: "Oscar Piastri" },
  races: { "2026-01": [2026, "Australian", "2026-03-08"], "2026-02": [2026, "Chinese", "2026-12-14"] },
  pairs: { "NOR-PIA": { races: 40, ahead: [22, 18], passes: [5, 7], last: [["2026-02", 1, 3, false, false], ["2026-01", null, 2, true, false]], best: [["2026-01", 4], null] } },
};

describe("head to head", () => {
  beforeEach(() => { history.replaceState(null, "", "#/drivers"); localStorage.clear(); });
  it("shows who finished ahead and who passed whom, in the order asked", () => {
    history.replaceState(null, "", "#/drivers/vs/PIA-NOR");
    render(<RivalsView data={data} index={index} now={new Date("2026-12-16")} />);
    expect(screen.getByLabelText("First driver")).toHaveValue("PIA");
    const nums = [...document.querySelectorAll(".rv-nums b")].map((b) => b.textContent);
    expect(nums).toEqual(["18", "22", "7", "5"]);
    expect(screen.getByText("40 races together. A retirement counts as finishing behind.")).toBeInTheDocument();
  });
  it("hides a result from the last week until it's watched, and shows a retirement as Out", () => {
    render(<RivalsView data={data} index={index} now={new Date("2026-12-16")} />);
    expect(screen.getByText("Hidden until you've watched it")).toBeInTheDocument();
    expect(screen.getByText("Out")).toBeInTheDocument();
  });
});
