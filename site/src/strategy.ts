/**
 * Strategy profiles: what top-10 finishers ran at each circuit.
 *
 * Dry and wet races are kept apart, so a rain race never stands in for a circuit's usual plan.
 * Newer exports split them already (dryRaces, wet); older ones mix them, so the split is redone here.
 */

export type Plan = { seq: string; stops: number; share: number; stints: number[]; races?: number };
export type Profile = {
  races: number;
  years: number[];
  laps: number;
  stops: Record<string, number>;
  /** dry plans only, most used first */
  plans: Plan[];
  /** races the dry plans come from; absent in older exports */
  dryRaces?: number;
  /** safety cars, pit-stop cost and tyre wear here; pit loss and wear need lap times in the export */
  conditions?: { races: number; sc: number; vsc?: number; pitLoss?: number; wear?: Record<string, number> };
  /** rain races, kept apart; older exports leave it out until normalised */
  wet?: { races?: number; years?: number[]; plans: Plan[] };
  /** the tyre wear model's fit here; only exported when it beat the simple methods on seasons it had not seen */
  tyres?: Tyres;
};

/** [tyre age in laps, seconds slower than the same tyre when new], fuel taken out */
export type WearPoint = [number, number];
export type CompoundWear = { perLap: number; offset: number; stints: number; maxAge: number; curve: WearPoint[] };
export type Tyres = {
  /** seconds a lap gained as fuel burns off and the track rubbers in */
  fuel: number;
  races: number;
  stints: number;
  compounds: Partial<Record<"S" | "M" | "H", CompoundWear>>;
  /** walk-forward check: average lap-time miss, model vs the best simple method */
  checked?: { years: number[]; races: number; model: number; baseline: number; baselineName: string };
};
type Raw = Profile;

/** fewer races than this and a circuit's plans are a hint, not a pattern */
export const THIN = 3;

export const isWet = (seq: string) => /[IW]/.test(seq);

export function normalizeProfile(p: Raw): Profile {
  if (p.wet) return { ...p, wet: p.wet };
  return { ...p, plans: p.plans.filter((x) => !isWet(x.seq)), wet: { plans: p.plans.filter((x) => isWet(x.seq)) } };
}

export function normalizeProfiles(data: Record<string, Raw>): Record<string, Profile> {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, normalizeProfile(v)]));
}

/** how many races the dry plans stand on */
export const sampleSize = (p: Profile) => p.dryRaces ?? p.races;

export const isThin = (p: Profile) => sampleSize(p) < THIN;

export const racesWord = (n: number) => `${n} race${n === 1 ? "" : "s"}`;

/** the headline for a circuit's usual plan, never a wet one */
export function usualPlanLabel(p: Profile | undefined, name: (seq: string) => string): string {
  if (!p) return "No history";
  if (p.plans[0]) return name(p.plans[0].seq);
  if (p.wet?.plans.length) return p.wet.years?.length ? `Only wet races (${p.wet.years.join(", ")})` : "Only wet races on record";
  return "No history";
}

const TYRE: Record<string, string> = { S: "Soft", M: "Medium", H: "Hard" };

/** "Safety car in 4 of 7 races" and friends, for the circuit facts; empty when the export has none */
export function conditionLines(p: Profile | undefined): { k: string; v: string; note: string }[] {
  const c = p?.conditions;
  if (!c || !c.races) return [];
  const out = [{ k: "Safety car", v: `${Math.round((100 * c.sc) / c.races)}%`, note: `Came out in ${c.sc} of ${racesWord(c.races)} here.` }];
  if (c.vsc != null) out.push({ k: "Virtual safety car", v: `${Math.round((100 * c.vsc) / c.races)}%`, note: `In ${c.vsc} of ${racesWord(c.races)}.` });
  if (c.pitLoss != null) out.push({ k: "A pit stop costs", v: `${c.pitLoss.toFixed(0)} s`, note: "In-lap and out-lap against the laps either side, under green flags." });
  const w = c.wear && Object.entries(c.wear).filter(([t]) => TYRE[t]);
  if (w && w.length) out.push({ k: "Tyre wear", v: w.map(([t, s]) => `${t} ${s.toFixed(2)}`).join(" · "), note: `Seconds a lap lost per lap of tyre age (${w.map(([t]) => TYRE[t]).join(", ")}), fuel-corrected.` });
  return out;
}

const ORDER = ["S", "M", "H"] as const;

/** seconds slower than new at `age`, read off the curve (straight between its points, flat past its end) */
export function wearAt(w: CompoundWear, age: number): number {
  const c = [[0, 0] as WearPoint, ...w.curve];
  if (age >= c[c.length - 1][0]) return c[c.length - 1][1];
  for (let i = 1; i < c.length; i++) {
    const [a0, s0] = c[i - 1], [a1, s1] = c[i];
    if (age <= a1) return s0 + ((s1 - s0) * (age - a0)) / (a1 - a0);
  }
  return 0;
}

/** average lap over a stint of `len` laps on new tyres, against a new soft */
const stintCost = (w: CompoundWear, len: number) => {
  let t = 0;
  for (let a = 1; a <= len; a++) t += w.offset + wearAt(w, a);
  return t / len;
};

/**
 * The plain-English reading of the wear model: which compound is quicker when new, and how long a stint has to be
 * before the harder one pays off. Only claims what both curves cover.
 */
export function tyreLines(t: Tyres | undefined): string[] {
  if (!t) return [];
  const have = ORDER.filter((c) => t.compounds[c]);
  const out: string[] = [];
  for (let i = 0; i + 1 < have.length; i++) {
    const a = t.compounds[have[i]]!, b = t.compounds[have[i + 1]]!;
    const gap = b.offset - a.offset;
    const an = TYRE[have[i]], bn = TYRE[have[i + 1]];
    // a harder tyre that looks quicker when new is a sign of who ran it and when, not of the rubber: don't claim it
    if (gap < 0.05) { out.push(`When new, the ${an} and ${bn} are too close to split on these races.`); continue; }
    let line = `A new ${an} is ${gap.toFixed(1)} s a lap quicker than a new ${bn}`;
    const top = Math.min(a.maxAge, b.maxAge);
    let cross = 0;
    for (let len = 2; len <= top; len++) if (stintCost(b, len) < stintCost(a, len)) { cross = len; break; }
    line += cross ? `; over a stint longer than about ${cross - 1} laps the ${bn} comes out ahead.` : `, and stays ahead over any stint up to ${top} laps.`;
    out.push(line);
  }
  return out;
}

/** a lap on `c` at tyre age `age`, in seconds against a new soft (fuel taken out) */
const lapOn = (t: Tyres, c: "S" | "M" | "H", age: number) => {
  const w = t.compounds[c]!;
  // past the oldest stint on record, keep wearing at the fitted rate instead of flattening off
  const extra = age > w.maxAge ? (age - w.maxAge) * w.perLap : 0;
  return w.offset + wearAt(w, Math.min(age, w.maxAge)) + extra;
};

export type UndercutInput = { gap: number; on: "S" | "M" | "H"; age: number; to: "S" | "M" | "H"; maxLaps?: number };

/**
 * The undercut: you stop now and fit `to`; the car `gap` seconds ahead, on the same `on` tyres at `age`, stops `k` laps
 * later and fits the same. Both pay the same pit loss, so what decides it is the laps you run on new rubber while they
 * run on old. Returns, for k = 1.., where you'd be against them once they've stopped (+ = ahead). Equal car pace assumed.
 */
export function undercutMargins(t: Tyres, { gap, on, age, to, maxLaps = 6 }: UndercutInput): number[] {
  if (!t.compounds[on] || !t.compounds[to]) return [];
  const out: number[] = [];
  let gain = 0;
  for (let k = 1; k <= maxLaps; k++) {
    gain += lapOn(t, on, age + k) - lapOn(t, to, k);
    // they then come out on new `to` tyres, k laps fresher than yours: that's only a threat later, not to the position now
    out.push(gain - gap);
  }
  return out;
}
