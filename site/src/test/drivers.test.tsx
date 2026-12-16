import { fireEvent, render, screen } from "@testing-library/react";
import { DriversView, ordinal, secs } from "../views/Drivers";
import type { Ratings, SiteIndex } from "../data";

const index = {
  asOf: "2026-11-30", calendar: [], races: [],
  teams: { "2026": { McLaren: { color: "#FF8000", accent: "#804000", drivers: ["NOR", "PIA"] } }, "2025": { McLaren: { color: "#FF8000", accent: "#804000", drivers: ["NOR", "PIA"] } } },
} as unknown as SiteIndex;

const row = (code: string, name: string, m: number, q: number, r: number | null, extra = {}) => ({
  code, name, team: "McLaren", overall: { m, sd: 0.1 }, quali: { m: q, sd: 0.1, n: 22, mate: { code: code === "NOR" ? "PIA" : "NOR", won: code === "NOR" ? 15 : 7, lost: code === "NOR" ? 7 : 15, pAhead: 0.9 } },
  ...(r == null ? {} : { race: { m: r, sd: 0.12, n: 18 } }), carRank: 3, cars: 11, ...extra,
});

const data: Ratings = {
  asOf: "2026-12-16", lap: 90, years: [2025, 2026],
  kinds: { quali: { sessions: 40, comparisons: 400, noise: 0.38, spreadSkill: 0.27, spreadForm: 0.12, check: { years: [2025, 2026], called: 100, right: 71, rate: 0.71 } },
           race: { sessions: 40, comparisons: 400, noise: 0.29, spreadSkill: 0.18, spreadForm: 0.11, check: { years: [2025, 2026], called: 90, right: 55, rate: 0.611 } } },
  seasons: {
    "2025": [row("NOR", "Lando Norris", 0.18, 0.3, 0.04), row("PIA", "Oscar Piastri", 0.08, 0.2, -0.04)],
    "2026": [row("NOR", "Lando Norris", 0.27, 0.34, 0.2), row("PIA", "Oscar Piastri", 0.07, 0.19, 0.25)],
  },
  drivers: {},
};

test("formats seconds and places", () => {
  expect(secs(0.271)).toBe("+0.27s");
  expect(secs(-0.1)).toBe("−0.10s");
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
});

test("ranks the latest season, shows the car, and re-ranks by race pace", () => {
  render(<DriversView data={data} index={index} />);
  const names = () => screen.getAllByRole("button", { expanded: false }).map((b) => b.querySelector(".dr-name")?.textContent);
  expect(names()).toEqual(["Lando Norris", "Oscar Piastri"]);
  expect(screen.getAllByText("McLaren · 3rd of 11 cars")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Race pace" }));
  expect(names()).toEqual(["Oscar Piastri", "Lando Norris"]);
});

test("opens a driver with the split, range, teammate record and career", () => {
  render(<DriversView data={data} index={index} />);
  fireEvent.click(screen.getByRole("button", { name: /Lando Norris/ }));
  expect(screen.getByText("vs PIA, qualifying")).toBeInTheDocument();
  expect(screen.getByText("15–7")).toBeInTheDocument();
  expect(screen.getByText("+0.14s to +0.40s")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /NOR season by season: 2025 \+0.18s, 2026 \+0.27s/ })).toBeInTheDocument();
});

test("season picker and the honest check", () => {
  render(<DriversView data={data} index={index} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Season" }), { target: { value: "2025" } });
  expect(screen.getByRole("button", { name: /Lando Norris/ })).toHaveTextContent("+0.18s");
  expect(screen.getByText("71%")).toBeInTheDocument();
  expect(screen.getByText("55 of 90 called right")).toBeInTheDocument();
});
