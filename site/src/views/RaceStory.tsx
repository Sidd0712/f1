import { useEffect, useMemo, useState } from "react";
import { loadLaps, type LapState, type RaceMeta } from "../data";
import { Lines } from "../components/Lines";
import { raceStory, storyLine } from "../replay/story";
import { GapSheetView } from "./GapSheet";
import { useMine } from "../mine";
import { displayName } from "../model/podium";
import "./story.css";

type Finish = { d: string; pos: number | null; status: string }[];
const ran = (s: string) => s === "Finished" || /Lap/.test(s);

/** every car's position on every lap: the whole race in one picture. It holds the result, so only show it after the flag. */
export function RaceStoryView({ meta, laps, finish }: { meta: RaceMeta; laps: Record<number, LapState>; finish: Finish }) {
  const mine = useMine();
  const s = useMemo(() => raceStory(meta, laps, meta.laps), [meta, laps]);
  const by = useMemo(() => new Map(meta.drivers.map((d) => [d.code, d])), [meta]);
  const end = useMemo(() => new Map(finish.filter((f) => f.pos != null && ran(f.status)).map((f) => [f.d, f.pos!])), [finish]);
  const podium = [...end].filter(([, p]) => p <= 3).map(([c]) => c);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const on = picked ?? new Set([...podium, ...(mine && by.has(mine.driver) ? [mine.driver] : [])]);
  const full = (c: string) => displayName(c, by.get(c)?.name);
  const [view, setView] = useState<"pos" | "gap">("pos");
  const toggle = (c: string) => { const n = new Set(on); if (!n.delete(c)) n.add(c); setPicked(n); };
  const seen = new Set<string>();
  const last = (o: { vals: (number | null)[] }) => o.vals.reduce<number>((at, v, i) => (v != null ? i : at), 0);
  // finishers in order, then the retirements, latest first
  const lines = [...s.order].sort((a, b) => (end.get(a.code) ?? 99) - (end.get(b.code) ?? 99) || last(b) - last(a)).map((o) => {
    const color = by.get(o.code)?.color ?? "#888888";
    const dash = seen.has(color);
    seen.add(color);
    return { code: o.code, name: full(o.code), color, vals: o.vals, dash, marks: o.pits };
  });
  const timed = useMemo(() => Object.values(laps).some((l) => l.cars.some((c) => c.pos !== 1 && c.lead != null)), [laps]);
  const ticks = [1, 5, 10, 15, 20].filter((t) => t <= lines.length);
  return (
    <section className="panel db-sec rs" aria-labelledby="rs-h">
      <header className="db-h"><h2 id="rs-h">The race in one picture</h2>
        {timed && (
          <div className="dr-seg" role="group" aria-label="What to draw">
            {([["pos", "Positions"], ["gap", "Gaps"]] as const).map(([k, l]) => <button key={k} aria-pressed={view === k} className={view === k ? "on" : ""} onClick={() => setView(k)}>{l}</button>)}
          </div>
        )}
      </header>
      <p className="db-lede">{storyLine(s, full, end, meta.grid)}</p>
      {view === "gap" ? <GapSheetView meta={meta} laps={laps} order={lines.map((l) => l.code)} on={on} toggle={toggle} name={full} dash={new Set(lines.filter((l) => l.dash).map((l) => l.code))} /> : <div className="rs-chart">
        <Lines lines={lines} on={on} onToggle={toggle}
          min={1} max={lines.length} invert ticks={ticks} fmt={(v) => `P${v}`} step={(i) => (i ? `Lap ${i}${laps[i]?.sc ? " · safety car" : ""}` : "Grid")}
          xTick={(i) => (i === 0 ? "Grid" : i % 10 === 0 ? String(i) : null)} bands={s.sc} height={(w) => (w < 560 ? 380 : 440)}
          label={`Position of every car on every lap. ${podium.map((c, i) => `P${i + 1} ${full(c)}`).join(", ")}. Use the arrow keys to read it lap by lap.`} />
      </div>}
      <p className="db-fine rs-key"><span><i className="pit" />Pit stop</span>{s.sc.length > 0 && <span><i className="sc" />Safety car</span>}<span>{view === "gap" ? "Gaps are taken at the end of each lap, in seconds of track, so a lapped car keeps counting." : "Tap a driver to follow them."} A dashed line is the second car of a team.</span>{s.gaps.map(([a, b]) => <span key={a}>There is no timing for laps {a} to {b}.</span>)}</p>
    </section>
  );
}

export function RaceStory({ slug, meta, finish }: { slug: string; meta: RaceMeta; finish: Finish }) {
  const [laps, setLaps] = useState<Record<number, LapState> | null>(null);
  useEffect(() => {
    let alive = true;
    const keys: (number | "final")[] = [...Array.from({ length: Math.floor(Math.max(meta.laps - 1, 0) / 10) + 1 }, (_, i) => i), "final"];
    Promise.all(keys.map((k) => loadLaps(slug, k).then((c) => Object.entries(c.laps), () => []))).then(
      (xs) => alive && setLaps(Object.fromEntries(xs.flat().map(([n, v]) => [Number(n), v]))));
    return () => { alive = false; };
  }, [slug, meta.laps]);
  return laps && Object.keys(laps).length > 1 ? <RaceStoryView meta={meta} laps={laps} finish={finish} /> : null;
}
