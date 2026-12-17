import { describe, expect, it } from "vitest";
import { seasonIcs } from "../season/ics";
import { FALLBACK } from "../season/calendar";

describe("season calendar file", () => {
  const ics = seasonIcs(FALLBACK, Date.UTC(2026, 11, 16));
  it("has one race event per round and one per sprint", () => {
    expect(ics.match(/BEGIN:VEVENT/g)!.length).toBe(24 + 10);
    expect(ics).toContain("SUMMARY:Bahrain GP\r\n");
    expect(ics).toContain("SUMMARY:Bahrain GP sprint");
  });
  it("makes day-only dates all-day events", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20270314\r\nDTEND;VALUE=DATE:20270315");
  });
  it("gives timed sessions a UTC start and end", () => {
    const ics2 = seasonIcs([{ year: 2026, round: 1, race: "Australian Grand Prix", location: "Melbourne", circuit: "Albert Park", sessions: { quali: "2026-03-07T05:00:00Z", sprint: null, race: "2026-03-08T04:00:00Z" } }], 0);
    expect(ics2).toContain("DTSTART:20260308T040000Z\r\nDTEND:20260308T060000Z");
    expect(ics2).toContain("SUMMARY:Australian GP qualifying");
  });
  it("escapes commas in places", () => {
    expect(ics).toContain("LOCATION:Bahrain International Circuit\\, Sakhir");
  });
});
