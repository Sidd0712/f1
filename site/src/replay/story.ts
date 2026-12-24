import type { LapState, RaceMeta } from "../data";

export type Story = {
  /** position on lap 0..n for each driver, null once out */
  order: { code: string; vals: (number | null)[]; pits: number[] }[];
  /** safety car, as runs of laps */
  sc: [number, number][];
  /** who led, as runs of laps */
  led: { code: string; from: number; to: number }[];
  /** laps the timing feed has no order for, as runs too long to draw through */
  gaps: [number, number][];
};

/** Laps without a usable order. Under a red flag the feed can lose half the field for a lap and shuffle the one before it. */
export function untimed(grid: string[], laps: Record<number, LapState>, last: number): Set<number> {
  const seen = [new Map(grid.map((c, i) => [c, i + 1]))], end = new Map<string, number>(), bad = new Set<number>();
  for (let n = 1; n <= last; n++) {
    seen[n] = new Map((laps[n]?.cars ?? []).flatMap((c) => (!c.out && c.pos != null ? [[c.d, c.pos] as const] : [])));
    seen[n].forEach((_, d) => end.set(d, n));
  }
  for (let n = 1; n <= last; n++) {
    if ([...end].filter(([d, m]) => m > n && !seen[n].has(d)).length < Math.min(4, end.size)) continue;
    bad.add(n);
    if (bad.has(n - 2)) continue;
    const moved = [...(seen[n - 1] ?? [])].flatMap(([d, p]) => { const was = seen[n - 2]?.get(d); return was == null ? [] : [Math.abs(p - was)]; });
    if (moved.length && moved.reduce((a, b) => a + b, 0) / moved.length >= 6) bad.add(n - 1);
  }
  return bad;
}

export function raceStory(meta: Pick<RaceMeta, "grid">, laps: Record<number, LapState>, last: number): Story {
  const by = new Map(meta.grid.map((c, i) => [c, { code: c, vals: [i + 1, ...Array(last).fill(null)] as (number | null)[], pits: [] as number[] }]));
  const sc: [number, number][] = [], led: Story["led"] = [], gaps: [number, number][] = [];
  const bad = untimed(meta.grid, laps, last);
  for (let n = 1; n <= last; n++) {
    const st = laps[n];
    if (bad.has(n)) { const g = gaps[gaps.length - 1]; if (g && g[1] === n - 1) g[1] = n; else gaps.push([n, n]); }
    if (!st) continue;
    for (const c of st.cars) {
      const d = by.get(c.d);
      if (!d) continue;
      if (!c.out && c.pos != null && !bad.has(n)) d.vals[n] = c.pos;
      if (c.pit) d.pits.push(n);
      if (c.pos === 1 && !bad.has(n)) { const l = led[led.length - 1]; if (l && l.code === c.d) l.to = n; else led.push({ code: c.d, from: n, to: n }); }
    }
    if (st.sc) { const r = sc[sc.length - 1]; if (r && r[1] === n - 1) r[1] = n; else sc.push([n, n]); }
  }
  // draw straight through a lap or two; anything longer stays a visible gap
  for (const [a, b] of gaps) if (b - a < 3) for (const d of by.values()) if (d.vals.slice(b + 1).some((v) => v != null)) for (let n = a; n <= b; n++) d.vals[n] = d.vals[n - 1];
  return { order: [...by.values()], sc, led, gaps: gaps.filter(([a, b]) => b - a >= 3) };
}

/** the race in one or two sentences, from the lap chart alone */
export function storyLine(s: Story, name: (c: string) => string, end: Map<string, number>, grid: string[]): string {
  const win = [...end].find(([, p]) => p === 1)?.[0];
  if (!win || !s.led.length) return "";
  const last = s.led[s.led.length - 1];
  const changes = s.led.length - 1;
  const from = grid.indexOf(win) + 1;
  // with a stretch untimed, who led when isn't known
  const out = [s.gaps.length ? `${name(win)} won from P${from}.` : changes === 0 ? `${name(win)} led every lap from P${from}.`
    : `The lead changed ${changes === 1 ? "once" : changes === 2 ? "twice" : `${changes} times`}. ${name(win)} started P${from}${last.code === win ? ` and led for good from lap ${last.from}` : ""}.`];
  const best = [...end].map(([c, p]) => ({ c, p, up: grid.indexOf(c) + 1 - p })).filter((x) => grid.includes(x.c) && x.c !== win).sort((a, b) => b.up - a.up || a.p - b.p)[0];
  if (best && best.up >= 5) out.push(`${name(best.c)} made up ${best.up} places to finish P${best.p}.`);
  return out.join(" ");
}
