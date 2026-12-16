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
