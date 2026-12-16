import geo from "../trackgeo.json";

/** [k, ax, ay]: svg = (ax + k * x, ay + k * y) for Web Mercator x, y in 0..1 (y down). */
export type Geo = [number, number, number];
export const trackGeo = (circuit: string): Geo | null => ((geo as Record<string, number[]>)[circuit] as Geo | undefined) ?? null;

/** Races run after dark (or into it), which get the night look. */
export const isNight = (circuit: string) => /marina bay|las vegas|losail|lusail|bahrain|jeddah|yas marina/i.test(circuit);

/** Satellite tile URL, or null when no imagery is configured (then the map draws as before). */
export function tileUrl(z: number, x: number, y: number, env: Record<string, string | undefined> = import.meta.env as unknown as Record<string, string | undefined>): string | null {
  const tpl = env.VITE_SAT_TILES;
  if (tpl) return tpl.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  const key = env.VITE_ARCGIS_KEY;
  if (key) return `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}?token=${encodeURIComponent(key)}`;
  return null;
}

export type Tile = { z: number; x: number; y: number; sx: number; sy: number; size: number };

/**
 * The 256px tiles that cover an svg box, at a zoom giving about `density` tile pixels per svg unit.
 * box is [x0, y0, x1, y1] in svg units.
 */
export function tilesFor([k, ax, ay]: Geo, box: [number, number, number, number], density = 5, maxZ = 18): Tile[] {
  const z = Math.max(1, Math.min(maxZ, Math.round(Math.log2((density * k) / 256))));
  const n = 2 ** z;
  const size = k / n;
  const tx0 = Math.floor(((box[0] - ax) / k) * n), tx1 = Math.floor(((box[2] - ax) / k) * n);
  const ty0 = Math.floor(((box[1] - ay) / k) * n), ty1 = Math.floor(((box[3] - ay) / k) * n);
  const out: Tile[] = [];
  for (let y = Math.max(ty0, 0); y <= Math.min(ty1, n - 1); y++)
    for (let x = tx0; x <= tx1; x++) out.push({ z, x: ((x % n) + n) % n, y, sx: ax + x * size, sy: ay + y * size, size });
  return out;
}

/** pos.json: seconds from lights out at which the leader finished laps 0, 1, 2 ... */
export type PosIndex = { hz: number; chunk: number; t: number[]; fit?: number };
/** pos-K.json: each car's fraction around the drawn outline (x10000), one sample per 1/hz seconds from sample `from`. */
export type PosChunk = { chunk: number; from: number; cars: Record<string, (number | null)[]> };

export const SCALE = 10000;

/** Race time (seconds) for a lap number, allowing fractions between laps. */
export function lapTime(t: number[], lap: number): number {
  if (!t.length) return 0;
  const l = Math.max(0, Math.min(lap, t.length - 1));
  const i = Math.floor(l);
  return i >= t.length - 1 ? t[t.length - 1] : t[i] + (t[i + 1] - t[i]) * (l - i);
}

/** Each car's fraction around the outline at race time `tau`, from whichever loaded chunk holds it. */
export function sampleAt(chunks: PosChunk[], hz: number, tau: number): Record<string, number> {
  const f = tau * hz;
  const i0 = Math.floor(f), w = f - i0;
  const out: Record<string, number> = {};
  // first pass wants both neighbours in one chunk (chunks share their boundary sample); second takes what there is
  for (const both of [true, false]) for (const c of chunks) {
    const a = i0 - c.from;
    for (const [code, v] of Object.entries(c.cars)) {
      if (code in out || a < 0 || a >= v.length - (both ? 1 : 0)) continue;
      const s0 = v[a], s1 = a + 1 < v.length ? v[a + 1] : s0;
      if (s0 == null) continue;
      let d = (s1 ?? s0) - s0;
      if (d > SCALE / 2) d -= SCALE;
      if (d < -SCALE / 2) d += SCALE;
      out[code] = ((((s0 + d * w) / SCALE) % 1) + 1) % 1;
    }
  }
  return out;
}

/** Rough lap time used to turn a gap to the leader into a distance around the lap, when real positions are missing. */
export const LAP_S = 88;

/** Leader lap-end times when there are no real positions: every lap takes LAP_S. */
export const syntheticTimes = (last: number) => Array.from({ length: Math.max(last, 0) + 1 }, (_, i) => i * LAP_S);

/** Seconds the leader took over lap `lap` -> `lap + 1`. */
export function lapSeconds(t: number[], lap: number): number {
  const i = Math.max(0, Math.min(lap, t.length - 2));
  const d = t.length > 1 ? t[i + 1] - t[i] : LAP_S;
  return d > 1 ? d : LAP_S;
}

/**
 * Without real positions: where a car is around the lap (0..1) at race time `tau`, from its gap to the leader
 * at the end of this lap and the next. The leader runs the lap at an even pace; everyone else trails by their gap.
 */
export function gapFrac(tau: number, lap: number, lead: number, nextLead: number | null): number {
  const w = tau / LAP_S - lap;
  const g = nextLead == null ? lead : lead + (nextLead - lead) * Math.max(0, Math.min(1, w));
  const s = w - g / LAP_S;
  return ((s % 1) + 1) % 1;
}

/** 1:02:07 or 4:05: race time since lights out. */
export function raceClock(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/**
 * Which cars get a name label, front-runners first, skipping any whose label would sit on one already placed.
 * pts are screen points in the same units as w and h (label box size).
 */
export function labelled(pts: { d: string; x: number; y: number }[], w: number, h: number): Set<string> {
  const kept: { x: number; y: number }[] = [];
  const out = new Set<string>();
  for (const p of pts) {
    if (kept.some((k) => Math.abs(k.x - p.x) < w && Math.abs(k.y - p.y) < h)) continue;
    kept.push(p);
    out.add(p.d);
  }
  return out;
}
