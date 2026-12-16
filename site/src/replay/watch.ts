import type { WatchRating } from "../data";

/** What made a race worth watching, in a few words, without saying what happened. Empty for a quiet race. */
export function watchWhy(w: WatchRating): string {
  const bits: string[] = [];
  if (w.passing >= 0.75) bits.push(`${w.passes} passes`);
  else if (w.passing <= 0.2) bits.push("Little passing");
  if (w.fight >= 0.75) bits.push("Win in play");
  if (w.chaos >= 0.8) bits.push(w.periods > 1 ? `${w.periods} safety cars` : "Safety car");
  return bits.join(" · ");
}

/** One word for the score, for screen readers and the list. */
export const watchWord = (score: number) => (score >= 8.5 ? "A classic" : score >= 6.5 ? "Worth it" : score >= 4 ? "Decent" : "Skippable");
