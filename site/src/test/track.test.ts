import { expect, test } from "vitest";
import { isNight, lapTime, nextLeads, progress, sampleAt, tileUrl, tilesFor, trackGeo, type PosChunk } from "../replay/track";

test("every drawn circuit has map coordinates", async () => {
  const tracks = (await import("../tracks.json")).default as Record<string, string>;
  for (const name of Object.keys(tracks)) expect(trackGeo(name), name).not.toBeNull();
});

test("tiles cover the box at a sensible zoom", () => {
  const g = trackGeo("Circuit de Spa-Francorchamps")!;
  const tiles = tilesFor(g, [-10, -10, 310, 180]);
  expect(tiles[0].z).toBeGreaterThanOrEqual(14);
  expect(tiles[0].z).toBeLessThanOrEqual(17);
  expect(tiles.length).toBeLessThan(150);
  expect(Math.min(...tiles.map((t) => t.sx))).toBeLessThanOrEqual(-10);
  expect(Math.max(...tiles.map((t) => t.sx + t.size))).toBeGreaterThanOrEqual(310);
});

test("no imagery without a key; ArcGIS with one; a template wins", () => {
  expect(tileUrl(15, 1, 2, {})).toBeNull();
  expect(tileUrl(15, 1, 2, { VITE_ARCGIS_KEY: "k" })).toBe("https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/15/2/1?token=k");
  expect(tileUrl(15, 1, 2, { VITE_ARCGIS_KEY: "k", VITE_SAT_TILES: "https://t/{z}/{y}/{x}" })).toBe("https://t/15/2/1");
});

test("night races", () => {
  expect(isNight("Marina Bay Street Circuit")).toBe(true);
  expect(isNight("Las Vegas Strip Circuit")).toBe(true);
  expect(isNight("Circuit de Spa-Francorchamps")).toBe(false);
});

test("lap times interpolate between laps", () => {
  expect(lapTime([0, 90, 180], 1.5)).toBe(135);
  expect(lapTime([0, 90, 180], 9)).toBe(180);
});

test("samples interpolate across the line and across chunks", () => {
  const chunks: PosChunk[] = [{ chunk: 0, from: 0, cars: { AAA: [9900, 100, 300] } }, { chunk: 1, from: 2, cars: { AAA: [300, 500], BBB: [null, 10] } }];
  expect(sampleAt(chunks, 1, 0.5).AAA).toBeCloseTo(0, 6);
  expect(sampleAt(chunks, 1, 2.5).AAA).toBeCloseTo(0.04, 6);
  expect(sampleAt(chunks, 1, 2.5).BBB).toBeUndefined();
});

test("cars without real positions run the lap and trail the leader by their gap", async () => {
  const { gapFrac, LAP_S, raceClock, labelled, lapSeconds, syntheticTimes } = await import("../replay/track");
  // leader starts lap 3 on the line, half a lap later is halfway round
  expect(gapFrac(3 * LAP_S, 3, 0, 0)).toBeCloseTo(0);
  expect(gapFrac(3.5 * LAP_S, 3, 0, 0)).toBeCloseTo(0.5);
  // 22 s behind is a quarter lap back
  expect(gapFrac(3.5 * LAP_S, 3, 22, 22)).toBeCloseTo(0.25);
  // the gap eases toward next lap's value
  expect(gapFrac(4 * LAP_S, 3, 22, 44)).toBeCloseTo(0.5);
  expect(raceClock(65)).toBe("1:05");
  expect(raceClock(3727)).toBe("1:02:07");
  const s = labelled([{ d: "A", x: 0, y: 0 }, { d: "B", x: 2, y: 1 }, { d: "C", x: 30, y: 0 }], 10, 4);
  expect([...s]).toEqual(["A", "C"]);
  expect(lapSeconds([0, 100, 190], 1)).toBe(90);
  expect(lapSeconds(syntheticTimes(3), 5)).toBe(LAP_S);
});

test("outline direction and start line, and the pit lane stretch", async () => {
  const { onOutline, pitShare } = await import("../replay/track");
  expect(onOutline({ dir: 1, sf: 0.9 }, 0.2)).toBeCloseTo(0.1);
  expect(onOutline({ dir: -1, sf: 0.1 }, 0.2)).toBeCloseTo(0.9);
  const m = { dir: 1, sf: 0, pit: { d: "", in: 0.95, out: 0.05 } };
  expect(pitShare(m, 0)).toBeCloseTo(0.5);
  expect(pitShare(m, 0.5)).toBeNull();
  const r = { dir: -1, sf: 0, pit: { d: "", in: 0.05, out: 0.95 } };
  expect(pitShare(r, 0)).toBeCloseTo(0.5);
  expect(pitShare(r, 0.9)).toBeNull();
});

test("measured circuit facts are well formed", async () => {
  const meta = (await import("../trackmeta.json")).default as Record<string, { dir: number; sf: number; pit?: { d: string; in: number; out: number } }>;
  const tracks = (await import("../tracks.json")).default as Record<string, string>;
  for (const [c, m] of Object.entries(meta)) {
    expect(tracks[c], c).toBeTruthy();
    expect([1, -1]).toContain(m.dir);
    expect(m.sf).toBeGreaterThanOrEqual(0);
    expect(m.sf).toBeLessThan(1);
    if (m.pit) expect(m.pit.d.startsWith("M")).toBe(true);
  }
});

test("a car that never finishes lap 1 falls back instead of sitting level with the leader", () => {
  const t = [0, 90, 180];
  const next = [{ d: "ANT", lead: 0 }, { d: "LAW", lead: 0.5 }, { d: "BOT", lead: null }];
  const leads = nextLeads(0, next, ["ANT", "LAW", "BOT"], t);
  const g = (d: string) => progress(45, t, 0, 0, leads.get(d) ?? null).g;
  expect(g("BOT")).toBeGreaterThan(g("LAW"));
  expect(g("LAW")).toBeGreaterThan(g("ANT"));
  // nothing to go on until the next lap has loaded, and later laps keep the gap they have
  expect(nextLeads(0, undefined, ["BOT"], t).get("BOT")).toBeUndefined();
  expect(nextLeads(3, next, ["BOT"], t).get("BOT")).toBeNull();
});
