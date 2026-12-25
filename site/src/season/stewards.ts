import type { Incident, StewardsRace } from "../data";

const LABEL: [RegExp, string][] = [
  [/CAUSING A COLLISION/, "Causing a collision"],
  [/FORCING ANOTHER DRIVER OFF/, "Forcing another driver off"],
  [/LEAVING THE TRACK/, "Leaving the track for an advantage"],
  [/SPEEDING IN THE PIT/, "Speeding in the pit lane"],
  [/TRACK LIMITS/, "Track limits"],
  [/UNSAFE RELEASE/, "Unsafe release from a stop"],
  [/YELLOW FLAG/, "Ignoring yellow flags"],
  [/BLUE FLAG/, "Ignoring blue flags"],
  [/RED FLAG/, "Red flag rules"],
  [/VSC|VIRTUAL SAFETY CAR/, "Virtual safety car rules"],
  [/SAFETY CAR/, "Safety car rules"],
  [/FALSE START|JUMP START/, "False start"],
  [/STARTING PROCEDURE|OUT OF POSITION|START PROCEDURE/, "Starting procedure"],
  [/MOV(ING|ED) UNDER BRAKING|ERRATIC|WEAVING/, "Erratic driving"],
  [/IMPEDING/, "Impeding"],
  [/PIT (LANE|ENTRY|EXIT)/, "Pit lane rules"],
  [/RACE DIRECTOR/, "Race director's instructions"],
];

/** the feed's capital letters as an offence people would name; null when the feed never gave one */
export function offence(why: string | null): string | null {
  if (!why) return null;
  return LABEL.find(([re]) => re.test(why))?.[1] ?? why.charAt(0) + why.slice(1).toLowerCase();
}

export type Row = { slug: string; lap: number | null; turn: number | null; cars: string[]; what: string | null; out: Incident[4]; pen: Record<string, string> };

export const rowsOf = (slug: string, r: StewardsRace): Row[] => r.rows.map(([lap, turn, cars, why, out, pen]) => ({ slug, lap, turn, cars, what: offence(why), out, pen }));

/** how often each offence ended in a penalty, out of the incidents the feed gives a decision for */
export function rates(rows: Row[], least = 5) {
  const by = new Map<string, { what: string; pen: number; decided: number; seen: number }>();
  for (const r of rows) {
    if (!r.what) continue;
    const x = by.get(r.what) ?? { what: r.what, pen: 0, decided: 0, seen: 0 };
    x.seen++;
    if (r.out === "penalty") x.pen++;
    if (r.out === "penalty" || r.out === "clear") x.decided++;
    by.set(r.what, x);
  }
  return [...by.values()].filter((x) => x.decided >= least).sort((a, b) => b.pen / b.decided - a.pen / a.decided || b.decided - a.decided);
}

export function punished(rows: Row[]) {
  const by = new Map<string, number>();
  for (const r of rows) for (const d of Object.keys(r.pen)) by.set(d, (by.get(d) ?? 0) + 1);
  return [...by].map(([d, n]) => ({ d, n })).sort((a, b) => b.n - a.n || a.d.localeCompare(b.d));
}

/** "10 s for VER", "No penalty", … */
export function verdict(r: Pick<Row, "out" | "pen">): string {
  const p = Object.entries(r.pen);
  if (p.length) return p.map(([d, x]) => `${x.replace(/^(\d+)s/, "$1 s").replace(/^[a-z]/, (l) => l.toUpperCase())} for ${d}`).join(", ");
  return { clear: "No penalty", later: "Decided after the race", open: "No decision shown", penalty: "Penalty" }[r.out];
}
