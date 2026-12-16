import { nextSession, until } from "../weekend/Glance";

const race = { year: 2026, round: 21, race: "Las Vegas Grand Prix", location: "Las Vegas", circuitId: "vegas", circuit: "Las Vegas", sessions: { quali: "2026-11-21T04:00:00Z", sprint: null, race: "2026-11-22T04:00:00Z" } };

test("next session is qualifying before it starts, then the race", () => {
  expect(nextSession(race, new Date("2026-11-19T12:00Z"))?.name).toBe("Qualifying");
  expect(nextSession(race, new Date("2026-11-21T07:00Z"))?.name).toBe("Race");
  expect(nextSession(race, new Date("2026-11-23T07:00Z"))).toBeNull();
});

test("countdowns read like a person would say them", () => {
  expect(until(40 * 60e3)).toBe("in 40 min");
  expect(until(5 * 3600e3 + 20 * 60e3)).toBe("in 5 h 20 min");
  expect(until(40 * 3600e3)).toBe("in 2 days");
  expect(until(-1)).toBe("now");
});
