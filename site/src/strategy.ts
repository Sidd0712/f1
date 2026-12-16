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
