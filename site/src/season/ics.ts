import type { CalendarEntry } from "../data";

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
};
const day = (iso: string) => iso.slice(0, 10).replace(/-/g, "");
const nextDay = (iso: string) => day(new Date(Date.parse(iso.slice(0, 10)) + 864e5).toISOString());
const esc = (s: string) => s.replace(/[\\,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");

function event(uid: string, title: string, when: string, mins: number, where: string, now: number): string[] {
  const timed = when.length > 10;
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@undercut`,
    `DTSTAMP:${stamp(now)}`,
    ...(timed
      ? [`DTSTART:${stamp(Date.parse(when))}`, `DTEND:${stamp(Date.parse(when) + mins * 60e3)}`]
      : [`DTSTART;VALUE=DATE:${day(when)}`, `DTEND;VALUE=DATE:${nextDay(when)}`]),
    `SUMMARY:${esc(title)}`,
    `LOCATION:${esc(where)}`,
    "END:VEVENT",
  ];
}

/** an iCalendar file with every race (and sprint) of the season; day-only dates become all-day events */
export function seasonIcs(races: CalendarEntry[], now = Date.now()): string {
  const year = races[0]?.year ?? "";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Undercut//Season calendar//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:F1 ${year}`];
  for (const r of races) {
    const name = r.race.replace(/ Grand Prix$/, " GP");
    const where = `${r.circuit}, ${r.location}`;
    if (r.sessions.quali && r.sessions.quali.length > 10) lines.push(...event(`${r.year}-${r.round}-q`, `${name} qualifying`, r.sessions.quali, 60, where, now));
    if (r.sessions.sprint) lines.push(...event(`${r.year}-${r.round}-s`, `${name} sprint`, r.sessions.sprint, 60, where, now));
    if (r.sessions.race) lines.push(...event(`${r.year}-${r.round}-r`, name, r.sessions.race, 120, where, now));
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

export function downloadIcs(races: CalendarEntry[]) {
  const blob = new Blob([seasonIcs(races)], { type: "text/calendar" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `f1-${races[0]?.year ?? "season"}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
