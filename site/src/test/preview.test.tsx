import { fireEvent, render, screen, within } from "@testing-library/react";
import bundle from "./fixtures/podium_bundle.json";
import { PodiumModel } from "../model/podium";
import type { CalendarEntry, PodiumBundle, RaceEntry, SiteIndex } from "../data";
import { alertFor, buildBrief, isRaceWeek, sessionsOf } from "../preview/brief";
import { Preview } from "../views/Preview";
import { PreviewAlerts } from "../views/PreviewAlerts";

const model = new PodiumModel(bundle as unknown as PodiumBundle);
const brazil: RaceEntry = { slug: "2026-20", year: 2026, round: 20, race: "Brazilian Grand Prix", circuit: "Autódromo José Carlos Pace", location: "Sao Paulo", date: "2026-11-08", laps: 71, hasLaps: true, hasLive: true, hasPrior: true };
const vegas: CalendarEntry = { year: 2026, round: 21, race: "Las Vegas Grand Prix", location: "Las Vegas", circuitId: "vegas", circuit: "Las Vegas Strip Street Circuit", sessions: { quali: "2026-11-21T04:00:00Z", sprint: null, race: "2026-11-22T04:00:00Z" } };
const index: SiteIndex = { asOf: "2026-11-16", teams: {}, races: [brazil], calendar: [vegas] };
const thursday = new Date("2026-11-19T08:00:00Z");

beforeEach(() => { localStorage.clear(); window.location.hash = ""; });

test("the brief for race week: next race, its sessions in order, odds sorted by win chance", () => {
  const b = buildBrief({ index, model, now: thursday })!;
  expect(b.race.round).toBe(21);
  expect(b.days).toBe(3);
  expect(b.sessions.map((s) => s.name)).toEqual(["Qualifying", "Race"]);
  expect(b.rows.length).toBe(22);
  expect(b.rows.every((r, i) => i === 0 || r.win <= b.rows[i - 1].win)).toBe(true);
  expect(b.favourite).toBe(b.rows[0]);
  expect(b.lede).toContain(b.favourite.name);
  expect(b.watch.length).toBeGreaterThan(0);
  expect(b.watch.length).toBeLessThanOrEqual(3);
  expect(isRaceWeek(b)).toBe(true);
  expect(isRaceWeek(buildBrief({ index, model, now: new Date("2026-11-12T08:00:00Z") }))).toBe(false);
});

test("a named race, sprint weekends and the testing note before a season starts", () => {
  const b = buildBrief({ index, model, now: new Date("2026-12-17T08:00:00Z"), slug: "2027-1" })!;
  expect(b.race.race).toBe("Bahrain Grand Prix");
  expect(b.sessions.map((s) => s.name)).toEqual(["Sprint", "Race"]);
  const heads = b.watch.map((w) => w.head);
  expect(heads).toContain("Sprint weekend");
  expect(b.watch.find((w) => w.head === "Odds from last season's form")?.text).toMatch(/Testing in Bahrain from 24 Feb/);
  expect(buildBrief({ index, model, now: thursday, slug: "2031-9" })).toBeNull();
});

test("the alert carries the race, the favourite and a line about this race, and links to its brief", () => {
  const b = buildBrief({ index, model, now: thursday })!;
  const a = alertFor(b, "https://sidd0712.github.io/f1");
  expect(a.title).toBe("Las Vegas Grand Prix, race in 3 days");
  expect(a.body.startsWith(b.lede)).toBe(true);
  expect(a.url).toBe("https://sidd0712.github.io/f1/#/preview/2026-21");
  const race = b.watch.find((w) => w.kind === "race");
  if (race) expect(a.body).toContain(race.short);
  // nothing in it that a result would decide
  expect(a.body).not.toMatch(/won|winner|points lead|leads the/i);
});

test("sessions sort by time and keep day-only dates", () => {
  expect(sessionsOf({ ...vegas, sessions: { quali: "2027-03-13", sprint: "2027-03-12", race: "2027-03-14" } }).map((s) => [s.name, s.timed])).toEqual([["Sprint", false], ["Qualifying", false], ["Race", false]]);
});

test("the page shows the lede, the sessions, six drivers' odds and what to watch", () => {
  localStorage.setItem("ri.watched.2026-20", "1");
  render(<Preview index={index} model={model} now={thursday} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Las Vegas");
  const odds = screen.getByRole("list", { name: "Win and podium chances" });
  expect(within(odds).getAllByRole("listitem")).toHaveLength(6); // the column header row is hidden from screen readers
  expect(screen.getByRole("heading", { name: "Worth watching" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Every driver/ })).toHaveAttribute("href", "#/weekend");
});

test("mid-season without standings there's no title section; an unwatched race hides it until seen", () => {
  render(<Preview index={index} model={model} now={thursday} />);
  expect(screen.queryByRole("heading", { name: "Title" })).toBeNull();
  // before a season starts the title is open, but the latest race still gates it while it's recent
  const off = new Date("2026-11-19T08:00:00Z");
  const pre: SiteIndex = { ...index, calendar: [] };
  render(<Preview index={pre} model={model} now={off} slug="2027-1" />);
  expect(screen.getByText(/Hidden until you've seen the Brazilian Grand Prix/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "I've seen it" }));
  expect(screen.queryByText(/Hidden until/)).toBeNull();
});

test("alert setup explains itself when the build has no key", () => {
  render(<PreviewAlerts vapidKey="" />);
  expect(screen.getByText(/no VAPID_PUBLIC_KEY/)).toBeInTheDocument();
});
