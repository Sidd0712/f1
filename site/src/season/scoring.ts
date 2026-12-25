/** The points race of any season, scored as it was or under another era's rules (Grands Prix only, no sprints). */
export type SeasonDriver = { name: string; team: string; color: string; pos: (number | null)[]; pts: number[]; /** points each retirement cost, by race (site_export/atlas.py) */ back?: number[] };
export type SeasonRaces = { races: [slug: string, race: string][]; drivers: Record<string, SeasonDriver> };

export type System = { id: string; label: string; short: string; points: number[] | null; note: string; /** hand back the points lost to retirements */ back?: boolean };
export const SYSTEMS: System[] = [
  { id: "real", label: "As scored", short: "the real points", points: null, note: "Points as they were given at each Grand Prix, fastest-lap points and half-points races included." },
  { id: "2003", label: "2003–09", short: "2003–09 points", points: [10, 8, 6, 5, 4, 3, 2, 1], note: "10 for a win, 8 for second, down to 1 for eighth. Winning was worth little more than finishing second." },
  { id: "1991", label: "1991–2002", short: "1991–2002 points", points: [10, 6, 4, 3, 2, 1], note: "10 for a win, 6 for second, points for the top six only." },
  { id: "dnf", label: "No retirements", short: "points with every retirement handed back", points: null, back: true, note: "A driver who retired gets what a car in that place, at that stage of a race, usually goes on to score. Crashes and breakdowns count alike, and nobody else loses points for it." },
  { id: "wins", label: "Wins only", short: "wins alone", points: [1], note: "One point for a win and nothing else. Level on wins, more second places decide it, then thirds." },
];

export type Row = { code: string; name: string; team: string; color: string; total: number; cum: number[]; dash: boolean };

/** the systems this season's data can answer */
export const systemsFor = (s: SeasonRaces) => SYSTEMS.filter((x) => !x.back || Object.values(s.drivers).some((d) => d.back));

/** best finishing record first: most wins, then most seconds, and so on */
function countback(a: SeasonDriver, b: SeasonDriver): number {
  const n = (d: SeasonDriver, p: number) => d.pos.filter((x) => x === p).length;
  for (let p = 1; p <= 22; p++) if (n(a, p) !== n(b, p)) return n(b, p) - n(a, p);
  return 0;
}

export function score(s: SeasonRaces, sys: System): Row[] {
  const rows = Object.entries(s.drivers).map(([code, d]) => {
    let t = 0;
    const cum = s.races.map((_, i) => (t += sys.points ? (d.pos[i] ? sys.points[d.pos[i]! - 1] ?? 0 : 0) : (d.pts[i] ?? 0) + (sys.back ? d.back?.[i] ?? 0 : 0)));
    return { code, name: d.name, team: d.team, color: d.color, total: t, cum, dash: false };
  });
  rows.sort((a, b) => b.total - a.total || countback(s.drivers[a.code], s.drivers[b.code]) || a.code.localeCompare(b.code));
  const seen = new Set<string>();
  for (const r of rows) { r.dash = seen.has(r.color); seen.add(r.color); }
  return rows;
}

/** the round after which the leader could no longer be caught on these points, or null if it went to the last race */
export function settledAt(rows: Row[], sys: System, realMax = 25): number | null {
  if (rows.length < 2) return null;
  const top = rows[0], n = top.cum.length, win = sys.points ? sys.points[0] : realMax;
  let since: number | null = null;
  for (let i = 0; i < n; i++) {
    const rival = Math.max(...rows.slice(1).map((r) => r.cum[i]));
    if (top.cum[i] - rival > (n - 1 - i) * win) { since ??= i + 1; } else since = null;
  }
  return since != null && since < n ? since : null;
}
