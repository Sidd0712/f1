import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Term } from "../components/Term";
import { loadLaps, loadMeta, loadResult, loadUndercut, loadWatch, type Duel, type LapState, type RaceMeta, type RaceResult, type SiteIndex, type WatchRating } from "../data";
import { WatchScore } from "../components/WatchScore";
import { watchWhy, watchWord } from "../replay/watch";
import { clockReducer, raceChangers, type Laps } from "../replay/logic";
import { Board, ChangerStrip } from "./Board";
import { RacePace } from "./RacePace";
import { ValuePair } from "../components/ValuePair";
import { Skeleton } from "../components/Skeleton";
import { StartLights } from "../components/StartLights";
import { TrackMap, usePositions, type LiveRow } from "../components/TrackMap";
import { lapSeconds, syntheticTimes } from "../replay/track";
import type { Car } from "../data";
import { markWatched } from "../weekend/state";
import "./replay.css";
import "./trackmap.css";
import { placeName } from "../names";
import { mineKind, useMine } from "../mine";
import "../components/mine.css";

const CHUNK = 10;
const calm = () => !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
type Key = number | "final";
const chunkOf = (lap: number, last: number): Key => (lap >= last ? "final" : Math.floor(lap / CHUNK));
/** how many times faster than the real race the clock runs */
const SPEEDS = [1, 10, 20, 50];
const Icon = ({ playing }: { playing: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18">
    {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /> : <path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.2-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5z" fill="currentColor" />}
  </svg>
);

export function Replay({ slug, index }: { slug: string; index: SiteIndex }) {
  const [meta, setMeta] = useState<RaceMeta | null>(null);
  const [laps, setLaps] = useState<Laps>({});
  const [loaded, setLoaded] = useState<Set<Key>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [pauseOnChanger, setPauseOnChanger] = useState(true);
  const [clock, dispatch] = useReducer(clockReducer, { lap: 0, revealed: 0, playing: false, speed: 2000, last: 0 });
  const seenChangers = useRef(0);
  const pending = useRef(new Set<Key>());
  const [resultError, setResultError] = useState(false);
  const [lights, setLights] = useState(false);
  const [mult, setMult] = useState(20);
  const clockEl = useRef<HTMLSpanElement>(null);
  const pos = usePositions(slug, clock.lap);
  const [liveRows, setLiveRows] = useState<LiveRow[] | null>(null);
  const [ghost, setGhost] = useState<{ d: string; lead: number } | null>(null);

  const [watch, setWatch] = useState<WatchRating | null>(null);
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const mine = useMine();
  useEffect(() => {
    loadMeta(slug).then(setMeta, (e: Error) => setError(e.message));
    loadWatch().then((w) => setWatch(w[slug] ?? null), () => setWatch(null));
    loadUndercut().then((u) => setDuels(u.races[slug] ?? []), () => setDuels(null));
  }, [slug]);

  const last = meta?.laps ?? 0;
  const state = clock;
  const act = (a: Parameters<typeof clockReducer>[1]) => dispatch(a);
  const needKeys: Key[] = [];
  for (let k = 0; k <= Math.floor(Math.min(state.revealed, Math.max(last - 1, 0)) / CHUNK); k++) needKeys.push(k);
  if (last > 0 && state.revealed >= last) needKeys.push("final");
  const need = needKeys.join(",");

  useEffect(() => {
    if (meta) dispatch({ type: "init", last: meta.laps });
  }, [meta]);

  useEffect(() => {
    if (!meta) return;
    for (const k of needKeys) {
      if (loaded.has(k) || pending.current.has(k)) continue;
      pending.current.add(k);
      loadLaps(slug, k).then(
        (c) => {
          setLaps((l) => ({ ...l, ...Object.fromEntries(Object.entries(c.laps).map(([n, v]) => [Number(n), v as LapState])) }));
          setLoaded((s) => new Set(s).add(k));
          pending.current.delete(k);
        },
        () => {
          pending.current.delete(k);
          setError(k === "final" ? "Couldn't load the last lap." : `Couldn't load laps ${k * CHUNK}–${k * CHUNK + CHUNK - 1}.`);
          dispatch({ type: "pause" });
        },
      );
    }
  }, [meta, need, loaded, slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (meta && last > 0 && state.revealed >= last && !result) {
      markWatched(slug);
      if (!resultError) loadResult(slug).then(setResult, () => setResultError(true));
    }
  }, [meta, state.revealed, last, result, slug, resultError]);

  const ready = loaded.has(chunkOf(state.lap, last));
  const fake = useMemo(() => syntheticTimes(last), [last]);
  const pitLaps = useMemo(() => {
    const out: Record<string, number[]> = {};
    for (const [n, st] of Object.entries(laps)) for (const c of st.cars) if (c.pit) (out[c.d] ??= []).push(Number(n));
    return out;
  }, [laps]);
  const times = pos.idx ? pos.idx.t : fake;
  const lapMs = (lapSeconds(times, clock.lap) * 1000) / mult;
  useEffect(() => {
    if (!clock.playing || !ready || !meta) return;
    const t = setTimeout(() => dispatch({ type: "tick" }), lapMs);
    return () => clearTimeout(t);
  }, [clock.playing, clock.lap, lapMs, ready, meta]);

  const changers = useMemo(() => raceChangers(laps, state.lap), [laps, state.lap]);
  useEffect(() => {
    if (changers.length > seenChangers.current) {
      seenChangers.current = changers.length;
      if (pauseOnChanger) dispatch({ type: "pause" });
    }
  }, [changers, pauseOnChanger]);

  if (error && !meta) return <p className="sub" role="alert">{error}</p>;
  if (!meta) return <Skeleton />;

  const entry = index.races.find((r) => r.slug === slug);
  const teamOf = Object.fromEntries(meta.drivers.map((d) => [d.code, d.team]));
  const colors = Object.fromEntries(meta.drivers.map((d) => [d.code, d.color]));
  const latest = changers[changers.length - 1];
  const prior = meta.prior ? [...meta.prior].sort((x, y) => y.p - x.p).slice(0, 5) : null;

  const grid: Car[] = meta.grid.map((d, i) => ({ d, pos: i + 1, gap: null, lead: i * 0.6, cmp: null, age: null, pit: false, out: false }));
  const cars = laps[state.lap]?.cars ?? (state.lap > 0 ? [] : grid);
  // the board follows the map: same order and gaps as the dots, as they move through the lap
  const byCode = new Map(cars.map((c) => [c.d, c]));
  const order = liveRows && (state.lap > 0 || clock.playing) && liveRows.every((r) => byCode.has(r.d))
    ? liveRows.map((r, i) => ({ d: r.d, pos: i + 1, pit: r.pit, gap: i ? r.g - liveRows[i - 1].g : null }))
    : cars.filter((c) => !c.out && c.pos != null).sort((x, y) => x.pos! - y.pos!).map((c) => ({ d: c.d, pos: c.pos!, pit: c.pit, gap: c.gap }));
  const real = pos.idx && pos.chunks.length ? { idx: pos.idx, chunks: pos.chunks } : null;
  const start = () => (state.lap === 0 && !clock.playing && !lights && !calm() ? setLights(true) : act({ type: clock.playing ? "pause" : "play" }));

  return (
    <section className="replay rp">
      <div className="rp-stage">
        <TrackMap circuit={meta.circuit} cars={cars} next={laps[state.lap + 1]?.cars} colors={colors} lap={state.lap} times={times} real={real} playing={clock.playing && ready} lapMs={lapMs} clockRef={clockEl} pitLaps={pitLaps} onOrder={setLiveRows} ghost={clock.playing ? null : ghost} mine={mine?.driver} />

        <header className="rp-title ov" style={{ ["--d" as string]: "1.5s" }}>
          <a className="back" href="#/replay">All races</a>
          <h1>{entry ? placeName(entry.location) : meta.circuit}</h1>
          <p>{meta.race} · {meta.year}</p>
          {watch && state.lap === 0 && (
            <div className="rp-watch"><WatchScore w={watch} size={40} /><span><b>{watchWord(watch.score)}</b>{watchWhy(watch) && <small>{watchWhy(watch)}</small>}</span></div>
          )}
          {prior && state.lap === 0 && (
            <div className="rp-prior glass">
              <span className="k">Our podium read before the race</span>
              <ul>{prior.map((p) => <li key={p.code}><i style={{ background: colors[p.code] }} /><b>{p.code}</b><ValuePair model={p.p} base={p.baseline} /></li>)}</ul>
            </div>
          )}
        </header>

        <aside className="rp-order glass ov" aria-label="Running order" style={{ ["--d" as string]: "1.7s" }}>
          <div className="rp-order-h"><span>Lap <b className="num">{state.lap}</b><small className="num">/{last}</small></span>{laps[state.lap]?.sc && <em><Term id="safety-car">Safety car</Term></em>}</div>
          <ol>
            {order.map((c) => (
              <li key={c.d} className={{ driver: "is-mine", team: "is-mate", none: "" }[mineKind(mine, c.d, teamOf[c.d]) ?? "none"]} style={{ ["--tc" as string]: colors[c.d] ?? "#888" }}>
                <span className="p num">{c.pos}</span><i /><b>{c.d}</b>
                <span className="g num">{c.pit ? "Pit" : c.pos === 1 ? (state.lap || clock.playing ? "Leader" : "Pole") : c.gap != null ? `+${c.gap.toFixed(1)}` : ""}</span>
              </li>
            ))}
          </ol>
        </aside>

        <div className="rp-toast"><ChangerStrip latest={latest} lap={state.lap} /></div>
        {lights && <div className="rp-lights"><StartLights onDone={() => { setLights(false); act({ type: "play" }); }} /></div>}

        <div className="rp-dock glass ov" style={{ ["--d" as string]: "1.8s" }}>
          {clock.needsConfirm != null ? (
            <div className="confirm" role="alertdialog" aria-label="Skip ahead">
              <span>This will show you laps you haven't seen.</span>
              <button className="ctl" onClick={() => act({ type: "seek", lap: clock.needsConfirm!, confirmed: true })}>Show lap {clock.needsConfirm}</button>
              <button className="ctl" onClick={() => act({ type: "cancel" })}>Stay here</button>
            </div>
          ) : (
            <>
              <button className="play" aria-label={clock.playing ? "Pause" : state.lap === 0 ? "Start" : "Play"} onClick={start}><Icon playing={clock.playing} /></button>
              <div className="steps">
                <button className="ctl" aria-label="Back a lap" onClick={() => act({ type: "step", delta: -1 })}>−1</button>
                <button className="ctl" aria-label="Forward a lap" onClick={() => act({ type: "step", delta: 1 })}>+1</button>
                <button className="ctl" aria-label="+5 laps" onClick={() => act({ type: "jump" })}>+5</button>
              </div>
              <div className="read">
                <span className="lapnow">Lap <b data-testid="lap-now" className="num">{state.lap}</b><small className="num">/{last}</small></span>
                <span className="time" title={real ? "Race time since lights out" : "Estimated race time"}><span ref={clockEl} className="num">0:00</span>{!real && <small>est.</small>}</span>
              </div>
              <input type="range" aria-label="Lap" min={0} max={last} value={state.lap} onChange={(e) => act({ type: "seek", lap: Number(e.target.value) })} style={{ ["--p" as string]: `${last ? (100 * state.lap) / last : 0}%`, ["--r" as string]: `${last ? (100 * state.revealed) / last : 0}%` }} />
              <div className="speeds" role="radiogroup" aria-label="Speed">
                {SPEEDS.map((m) => <button key={m} role="radio" aria-checked={mult === m} className={mult === m ? "on" : ""} onClick={() => setMult(m)}>{m}×</button>)}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="rp-body">
      <Board
        meta={meta} laps={laps} lap={state.lap} last={last} index={index} changers={changers}
        controls={null}
        onGhost={setGhost}
        duels={duels}
        notices={
          <>
            {error && <p className="sub" role="alert">{error} <button className="ctl" onClick={() => { setError(null); setLoaded(new Set(loaded)); }}>Retry</button></p>}
            {resultError && <p className="sub" role="alert">Couldn't load the result. <button className="ctl" onClick={() => setResultError(false)}>Retry</button></p>}
          </>
        }
        footer={<label className="toggle"><input type="checkbox" checked={pauseOnChanger} onChange={(e) => setPauseOnChanger(e.target.checked)} /> Pause on race changers</label>}
      />

      {result && state.revealed >= last && (
        <div className="panel reveal">
          <div className="ph"><h2>Final result</h2><span className="meta">Next to what we said before the race</span></div>
          <ol>
            {result.finish.map((f) => {
              const pr = meta.prior?.find((p) => p.code === f.code);
              return (
                <li key={f.code}><span className="fp">{f.pos ?? "–"}</span><i style={{ background: colors[f.code] }} /><b>{f.code}</b><span className="st">{f.status}</span>{pr && <ValuePair model={pr.p} base={pr.baseline} />}</li>
              );
            })}
          </ol>
          {changers.length > 0 && <p className="sub">Race changers we flagged: {changers.map((c) => `lap ${c.lap} (${c.reason})`).join(", ")}.</p>}
        </div>
      )}
      {result && state.revealed >= last && <RacePace laps={laps} result={result} colors={colors} />}
      </div>
    </section>
  );
}
