import { afterEach, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Footer } from "../components/Footer";
import { countVisits, visitPath } from "../visits";

const w = window as Window & { goatcounter?: { count?: unknown } };
const tag = () => document.querySelector<HTMLScriptElement>('script[src*="count.js"]');
let stop = () => {};
afterEach(() => { stop(); delete w.goatcounter; history.replaceState(null, "", "#/"); });

test("a page is counted by name, without the grid someone built", () => {
  expect(visitPath("")).toBe("/");
  expect(visitPath("#/replay/2026-20")).toBe("/replay/2026-20");
  expect(visitPath("#/about/words/undercut")).toBe("/about/words/undercut");
  expect(visitPath("#/lab/grid/monza/VER-NOR-PIA")).toBe("/lab/grid");
});

test("nothing loads without an account", () => {
  stop = countVisits(undefined);
  expect(tag()).toBeNull();
});

test("counts the first page and each new one once", () => {
  history.replaceState(null, "", "#/drivers");
  stop = countVisits("undercut");
  expect(tag()!.dataset.goatcounter).toBe("https://undercut.goatcounter.com/count");
  const count = vi.fn();
  w.goatcounter!.count = count;
  tag()!.dispatchEvent(new Event("load"));
  history.replaceState(null, "", "#/season");
  window.dispatchEvent(new Event("hashchange"));
  window.dispatchEvent(new Event("hashchange"));
  expect(count.mock.calls.map(([v]) => v.path)).toEqual(["/drivers", "/season"]);
});

test("the footer carries Formula 1's trademark sentence", () => {
  render(<Footer />);
  expect(screen.getByText(/This website is unofficial and is not associated in any way with the Formula 1 companies\. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B\.V\./)).toBeInTheDocument();
});
