import type { PodiumBundle } from "../data";

export type Entry = { driver: string; team: string; grid: number; gap?: number | null };
export type Factor = { key: "grid" | "teamPace" | "teamQuali" | "driver"; detail: string; pts: number };
export type Pred ={ driver: string; team: string; grid: number; p: number; baseline: number };
type Row = Record<string, unknown>;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/_/g, " ").trim();

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;

// drivers who race under a name other than their first given name
const KNOWN_AS: Record<string, string> = { ANT: "Kimi Antonelli" };

export function displayName(code: string, full?: string | null): string {
  if (KNOWN_AS[code]) return KNOWN_AS[code];
  return full && full.trim() ? full.trim() : code;
}

export function norm3(z: number[]): number[] {
  let lo = -15, hi = 15;
  const sig = (s: number) => z.map((v) => 1 / (1 + Math.exp(-(v + s))));
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (sig(mid).reduce((a, b) => a + b, 0) > 3) hi = mid;
    else lo = mid;
  }
  return sig((lo + hi) / 2);
}

/**
 * Changes to the call while the grid is still a guess (season/pace.ts sets them): `keep` pulls every driver's logit
 * toward the field (1 leaves it alone), `shift` adds a per-driver logit from that weekend's practice.
 */
export type Unsure = { keep: number; shift?: Map<string, number> };

export class PodiumModel {
  private m: Record<string, any>;
  private feats: string[];
  private drivers: Map<string, Row>;
  private teams: Map<string, Row>;
  private slot: Map<number, number>;
  private gapBySlot: Map<number, number>;
  constructor(private b: PodiumBundle, private unsure: Unsure = { keep: 1 }) {
    this.m = b.model as Record<string, any>;
    this.feats = this.m.features;
    this.drivers = new Map(b.drivers.map((d) => [d.Driver as string, d]));
    this.teams = new Map(b.teams.map((t) => [t.TeamKey as string, t]));
    this.slot = new Map(Object.entries(this.m.slot_table as Record<string, number>).map(([k, v]) => [Number(k), v]));
    this.gapBySlot = new Map(Object.entries(this.m.gap_by_slot as Record<string, number>).map(([k, v]) => [Number(k), v]));
  }

  get bundle(): PodiumBundle {
    return this.b;
  }

  slotRate(g: number): number {
    return this.slot.get(g) ?? Math.min(...this.slot.values());
  }

  private slotLogit(g: number): number {
    const r = Math.min(Math.max(this.slot.get(g) ?? this.slot.get(Math.max(...this.slot.keys()))!, 0.01), 0.99);
    return Math.log(r / (1 - r));
  }

  private features(e: Entry, mobility: number | null): number[] {
    const f = this.m.fills as Record<string, number>;
    const d = this.drivers.get(e.driver);
    const t = this.teams.get(e.team);
    const pick = (row: Row | undefined, k: string) => (row && num(row[k]) !== null ? (row[k] as number) : f[k]);
    const g = Math.trunc(e.grid);
    const v: Record<string, number> = {
      LogGrid: Math.log(Math.max(g, 1)),
      SlotLogit: this.slotLogit(g),
      QualiGapPct: num(e.gap) ?? this.gapBySlot.get(g) ?? f.gap_global,
      TeamPace: pick(t, "TeamPace"),
      TeamQuali: pick(t, "TeamQuali"),
      TeamDnf: pick(t, "TeamDnf"),
      DriverEdge: pick(d, "DriverEdge"),
      CircuitMobility: mobility ?? f.CircuitMobility,
    };
    return this.feats.map((k) => (v[k] - this.m.mu[k]) / this.m.sd[k]);
  }

  private shiftFor(driver: string): number {
    return this.unsure.shift?.get(driver) ?? 0;
  }

  private logits(entries: Entry[], xs: number[][]): number[] {
    return entries.map((e, k) => this.unsure.keep * xs[k].reduce((a, x, i) => a + x * this.m.coef[i], this.m.intercept as number) + this.shiftFor(e.driver));
  }

  predict(entries: Entry[], mobility: number | null = null): Pred[] {
    const z = this.logits(entries, entries.map((e) => this.features(e, mobility)));
    const p = norm3(z);
    const keep = this.unsure.keep;
    // the usual rate for a slot nobody has qualified in yet is pulled in the same way, so the two stay comparable
    const usual = keep === 1 ? entries.map((e) => this.slotRate(Math.trunc(e.grid))) : norm3(entries.map((e) => keep * this.slotLogit(Math.trunc(e.grid))));
    return entries.map((e, i) => ({ driver: e.driver, team: e.team, grid: Math.trunc(e.grid), p: p[i], baseline: usual[i] }));
  }

  explain(entries: Entry[], i: number, mobility: number | null = null): Factor[] {
    const xs = entries.map((e) => this.features(e, mobility));
    const idx = (k: string) => this.feats.indexOf(k);
    const mean = this.feats.map((_, k) => xs.reduce((a, x) => a + x[k], 0) / xs.length);
    const z = this.logits(entries, xs);
    const meanShift = entries.reduce((a, x) => a + this.shiftFor(x.driver), 0) / entries.length;
    const e = entries[i];
    const t = this.teams.get(e.team);
    const ranks = (k: string, desc: boolean) => {
      const vals = [...new Set(entries.map((x) => x.team))].map((tm) => num(this.teams.get(tm)?.[k]) ?? (desc ? -Infinity : Infinity));
      const v = num(t?.[k]) ?? (desc ? -Infinity : Infinity);
      return `${ordinal(vals.filter((w) => (desc ? w > v : w < v)).length + 1)} of ${vals.length}`;
    };
    const edge = num(this.drivers.get(e.driver)?.DriverEdge);
    const groups: [Factor["key"], string[], string][] = [
      ["grid", ["LogGrid", "SlotLogit", "QualiGapPct"], `Starts P${Math.trunc(e.grid)}`],
      ["teamPace", ["TeamPace", "TeamDnf"], `${e.team} ${ranks("TeamPace", true)} on recent race form`],
      ["teamQuali", ["TeamQuali"], `${e.team} ${ranks("TeamQuali", false)} on qualifying pace`],
      ["driver", ["DriverEdge"], edge == null ? "Few races vs teammate" : `${Math.abs(edge).toFixed(1)} places a race ${edge >= 0 ? "ahead of" : "behind"} teammate${this.unsure.shift?.has(e.driver) ? ", plus practice pace" : ""}`],
    ];
    const shiftOf = (fs: string[]) => fs.map(idx).filter((k) => k >= 0).reduce((a, k) => a + this.unsure.keep * this.m.coef[k] * (xs[i][k] - mean[k]), 0);
    const shifts = groups.map(([key, fs]) => shiftOf(fs) + (key === "driver" ? this.shiftFor(e.driver) - meanShift : 0));
    const total = shifts.reduce((a, b) => a + b, 0);
    // walk from an average car in this field to this car, one factor at a time, biggest first:
    // each step is the change in podium chance, so the steps add up exactly to (chance - average car)
    const at = (s: number) => norm3(z.map((v, j) => (j === i ? v - total + s : v)))[i];
    const order = groups.map((_, k) => k).sort((a, b) => Math.abs(shifts[b]) - Math.abs(shifts[a]));
    let acc = 0;
    const out = order.map((k) => {
      const before = at(acc);
      acc += shifts[k];
      return { key: groups[k][0], detail: groups[k][2], pts: (at(acc) - before) * 100 };
    });
    return out.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
  }

  /** podium chance of an average car in this field, where the explain() steps start */
  explainBase(entries: Entry[], i: number, mobility: number | null = null): number {
    const f = this.explain(entries, i, mobility);
    const p = this.predict(entries, mobility)[i].p;
    return p - f.reduce((a, x) => a + x.pts, 0) / 100;
  }

  why(entries: Entry[], i: number, mobility: number | null = null): string {
    const f = this.explain(entries, i, mobility);
    const top = Math.abs(f[0].pts);
    const fmt = (x: Factor) => `${x.detail} (${x.pts > 0 ? "+" : "−"}${Math.abs(x.pts) < 1 ? Math.abs(x.pts).toFixed(1) : Math.round(Math.abs(x.pts))})`;
    const keep = f.filter((x, k) => k === 0 || Math.abs(x.pts) >= top * 0.25);
    const dir = (up: boolean) => keep.filter((x) => (x.pts > 0) === up).map(fmt).join(", ");
    const parts = (f[0].pts > 0 ? [true, false] : [false, true]).map((up) => [up ? "Up" : "Down", dir(up)]).filter(([, s]) => s);
    return parts.map(([l, s]) => `${l}: ${s}.`).join(" ");
  }

  mobility(circuitName: string, location: string): number | null {
    const rows = this.b.circuits;
    const hit = rows.find((c) => plain(String(c.CircuitName)) === plain(circuitName)) ?? rows.find((c) => plain(String(c.Location)) === plain(location));
    return hit ? num(hit.CircuitMobility) : null;
  }

  /** average circuit mobility across every circuit in the bundle */
  mobilityAvg(): number | null {
    const v = this.b.circuits.map((c) => num(c.CircuitMobility)).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  reason(driver: string, team: string, up: boolean): string {
    const d = this.drivers.get(driver);
    const edge = d ? num(d.DriverEdge) : null;
    const ranked = [...this.teams.values()].sort((a, b) => (num(b.TeamPace) ?? -1) - (num(a.TeamPace) ?? -1)).map((t) => t.TeamKey);
    const rank = ranked.indexOf(team) + 1;
        if (!d || d.DriverNew) return "Few races on record, so we lean on the team's form.";
    if (up && edge != null && edge > 0.5) return `Finishing ${edge.toFixed(1)} places ahead of their teammate on average lately.`;
    if (!up && edge != null && edge < -0.5) return `Finishing ${Math.abs(edge).toFixed(1)} places behind their teammate on average lately.`;
    if (rank > 0) return `${team} is ${ordinal(rank)} of ${ranked.length} on recent race pace.`;
    return up ? "Recent race results beat their qualifying spots." : "Recent qualifying spots flatter their race results.";
  }

  /** the name a fan knows a driver by ("Kimi Antonelli"); the three-letter code when we have no name */
  displayName(code: string): string {
    return displayName(code, this.drivers.get(code)?.FullName as string | undefined);
  }

  /** each current team's recent form, best race pace first */
  teamForm(): { team: string; pace: number | null; quali: number | null; dnf: number | null; races: number | null; isNew: boolean }[] {
    const current = new Set(this.b.drivers.filter((d) => d.Current).map((d) => d.TeamKey as string));
    return this.b.teams
      .filter((t) => current.has(t.TeamKey as string))
      .map((t) => ({ team: t.TeamKey as string, pace: num(t.TeamPace), quali: num(t.TeamQuali), dnf: num(t.TeamDnf), races: num(t.SeasonRaces), isNew: Boolean(t.TeamNew) }))
      .sort((a, b) => (b.pace ?? -1) - (a.pace ?? -1));
  }

  projectedGrid(): Entry[] {
    const cur = this.b.drivers.filter((d) => d.Current);
    const grids = [...this.b.recentGrids].sort((a, b) => (b.Year as number) - (a.Year as number) || (b.Round as number) - (a.Round as number));
    const avg = (code: string) => {
      const g = grids.filter((r) => r.Driver === code && num(r.GridPosition) !== null).slice(0, 4).map((r) => r.GridPosition as number);
      return g.length ? g.reduce((a, b) => a + b, 0) / g.length : Infinity;
    };
    return cur
      .map((d) => ({ driver: d.Driver as string, team: d.TeamKey as string, a: avg(d.Driver as string) }))
      .sort((x, y) => x.a - y.a || x.driver.localeCompare(y.driver))
      .map((x, i) => ({ driver: x.driver, team: x.team, grid: i + 1 }));
  }
}
