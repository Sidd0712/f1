import { fireEvent, render, screen } from "@testing-library/react";
import { ValuePair } from "../components/ValuePair";
import { Tower } from "../components/Tower";
import { Shell } from "../components/Shell";

test("value pair shows whole numbers only", () => {
  render(<ValuePair model={0.614} base={0.48} label="grid alone" />);
  expect(screen.getByText("61%")).toBeInTheDocument();
  expect(screen.getByText(/48%/)).toBeInTheDocument();
  expect(screen.getByText(/grid alone/)).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("61.4");
});

test("value pair handles missing baseline", () => {
  render(<ValuePair model={0.05} base={null} />);
  expect(screen.getByText("5%")).toBeInTheDocument();
});

test("tower renders headers and team stripe", () => {
  render(
    <Tower
      columns={[{ key: "gap", label: "Gap", align: "right" }]}
      rows={[{ pos: 1, code: "NOR", color: "#FF8000", cells: { gap: "Leader" } }]}
    />,
  );
  expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Pos", "Driver", "Gap"]);
  expect(screen.getByTestId("stripe-NOR")).toHaveStyle({ background: "#FF8000" });
});

test("shell shows nav, data stamp and active route", () => {
  window.location.hash = "#/replay";
  render(<Shell asOf="2026-11-16" live>content</Shell>);
  for (const l of ["Home", "Race", "Replay", "Circuits", "Scorecard"]) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
  expect(screen.getByText("16 Nov 2026")).toBeInTheDocument();
  expect(screen.getAllByText("Replay")[0].closest("a")).toHaveAttribute("aria-current", "page");
});

test("a page off the menu lights up the tab it belongs to", () => {
  window.location.hash = "#/lab/grid";
  const { unmount } = render(<Shell asOf="2026-11-16" ahead={2027}>content</Shell>);
  expect(screen.getAllByText("2027")[0].closest("a")).toHaveAttribute("aria-current", "true");
  unmount();
  window.location.hash = "#/about";
  render(<Shell asOf="2026-11-16">content</Shell>);
  expect(screen.getAllByText("Scorecard")[0].closest("a")).toHaveAttribute("aria-current", "true");
});

test("shell hides the Race tab away from the laptop's live server", () => {
  window.location.hash = "#/weekend";
  render(<Shell asOf="2026-11-16">content</Shell>);
  expect(screen.getAllByText("Replay").length).toBeGreaterThan(0);
  expect(screen.queryByText("Race")).toBeNull();
});

test("the ? explains a number and closes again", async () => {
  const { Info } = await import("../components/Info");
  render(<p>Usual from P3<Info label="usual from P3">How often P3 has made the podium.</Info></p>);
  const b = screen.getByRole("button", { name: "What is usual from P3?" });
  expect(screen.queryByRole("note")).toBeNull();
  fireEvent.click(b);
  expect(screen.getByRole("note")).toHaveTextContent("How often P3");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("note")).toBeNull();
});

test("the usual rate says Same when it matches our number", async () => {
  const { ChanceSplit } = await import("../components/Chance");
  render(<ChanceSplit p={0.812} baseline={0.808} grid={1} />);
  expect(screen.getByText("Same")).toBeInTheDocument();
});
