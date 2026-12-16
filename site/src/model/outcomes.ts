/**
 * Win, top-10 and expected-points odds, derived from the podium model.
 *
 * The podium model only answers "top 3 or not". To spread that into a full finishing order we use a
 * Plackett-Luce race: each car gets a strength, and the order is drawn one place at a time in proportion
 * to the strengths left. The strengths are tuned so the simulated podium odds match the model's, then the
 * same simulations give win, top-10 and points odds. Each car also has a flat 7% chance of retiring
 * (roughly the recent rate), which sends it to the back. It's an estimate built on the podium odds, not a
 * separately trained model.
 */
export type Outcome = { win: number; podium: number; top10: number; points: number };

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/** small fast seeded generator, so the same grid always gives the same numbers */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(logw: number[], sims: number, seed: number, dnf: number): Outcome[] {
  const n = logw.length;
  const rand = rng(seed);
  const acc = logw.map(() => ({ win: 0, podium: 0, top10: 0, points: 0 }));
  const key = new Float64Array(n);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let s = 0; s < sims; s++) {
    // Gumbel-max trick: sorting log-strength + Gumbel noise draws a Plackett-Luce order
    // a retirement drops the car to the back, whatever its pace
    for (let i = 0; i < n; i++) key[i] = (rand() < dnf ? -1e9 : 0) + logw[i] - Math.log(-Math.log(rand() || 1e-12));
    idx.sort((a, b) => key[b] - key[a]);
    for (let pos = 0; pos < n; pos++) {
      const o = acc[idx[pos]];
      if (pos === 0) o.win++;
      if (pos < 3) o.podium++;
      if (pos < 10) { o.top10++; o.points += POINTS[pos]; }
    }
  }
  return acc.map((o) => ({ win: o.win / sims, podium: o.podium / sims, top10: o.top10 / sims, points: o.points / sims }));
}

/** Plackett-Luce log-strengths whose simulated podium odds match these podium chances */
export function strengths(podium: number[], seed = 7, dnf = 0.07): number[] {
  const target = podium.map((p) => Math.min(Math.max(p, 1e-4), 0.999));
  let logw = target.map((p) => Math.log(p / (1 - p)));
  // tune the strengths until the simulated podium odds match the model's
  for (let it = 0; it < 8; it++) {
    const sim = simulate(logw, 3000, seed + it, dnf);
    logw = logw.map((w, i) => w + 0.8 * (Math.log(target[i]) - Math.log(Math.max(sim[i].podium, 1e-4))));
  }
  return logw;
}

/** podium chances in, full odds out; the podium column comes back as the model's own numbers */
export function outcomes(podium: number[], sims = 12000, seed = 7, dnf = 0.07): Outcome[] {
  const n = podium.length;
  if (!n) return [];
  const logw = strengths(podium, seed, dnf);
  const out = simulate(logw, sims, seed, dnf);
  return out.map((o, i) => ({ ...o, podium: podium[i] }));
}
