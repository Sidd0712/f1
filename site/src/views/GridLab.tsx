import { circuitPhoto } from "../components/photos";
import { useEffect, useMemo, useState } from "react";
import type { CalendarEntry, SiteIndex } from "../data";
import type { Entry, PodiumModel } from "../model/podium";
import { GridBuilder } from "../components/GridBuilder";
import { Hero } from "../components/Hero";
import { formatDay } from "../components/Shell";
import { findProfile, type Profile } from "./Lab";
import { Circuit, Plans, Podium, driverColors } from "./Weekend";
import { fullCalendar, raceEnd } from "../season/calendar";
import { basisFor } from "../season/forecast";
import { forecaster, type Pace } from "../season/pace";
import { BasisTag } from "./Season";
import { LabTabs } from "./LabTabs";
import { ShareTake, gridFromCodes } from "../components/ShareTake";
import "./weekend.css";
import "./gridlab.css";

export const raceKey = (c: { year: number; round: number }) => `${c.year}-${c.round}`;
const KEY = (k: string) => `ri.gridlab.${k}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function loadGrid(key: string, base: Entry[]): Entry[] | null {
  try {
    const codes = JSON.parse(localStorage.getItem(KEY(key)) ?? "null") as string[] | null;
    if (!Array.isArray(codes) || codes.length !== base.length) return null;
    const by = new Map(base.map((e) => [e.driver, e]));
    if (!codes.every((c) => by.has(c))) return null;
    return codes.map((c, i) => ({ ...by.get(c)!, grid: i + 1 }));
  } catch {
    return null;
  }
}

function saveGrid(key: string, order: Entry[] | null) {
  try {
    if (order) localStorage.setItem(KEY(key), JSON.stringify(order.map((e) => e.driver)));
    else localStorage.removeItem(KEY(key));
  } catch {
    /* per-viewer convenience only */
  }
}

const renumber = (xs: Entry[]) => xs.map((e, i) => ({ ...e, grid: i + 1 }));

export function GridLab({ index, model: baseModel, now = new Date(), strat = null, pick, shared, pace = null }: { index: SiteIndex; model: PodiumModel | null; now?: Date; strat?: Record<string, Profile> | null; pick?: string; shared?: string; pace?: Pace | null }) {
  const races = useMemo(() => fullCalendar(index.calendar).filter((c) => (raceEnd(c) ?? -Infinity) > now.getTime()).sort((a, b) => a.year - b.year || a.round - b.round), [index, now]);
  const race: CalendarEntry | undefined = races.find((c) => raceKey(c) === pick) ?? races[0];
  const key = race ? raceKey(race) : "";
  const real = index.weekendGrid && race && index.weekendGrid.year === race.year && index.weekendGrid.round === race.round ? index.weekendGrid.grid : null;
  const fcFor = useMemo(() => (baseModel ? forecaster(baseModel, pace) : null), [baseModel, pace]);
  const fc = fcFor && race ? fcFor(race) : null;
  // the odds here are for the grid as set, so they skip the softening a guessed grid gets
  const model = fc?.given ?? null;
  const base = useMemo(() => (fc ? renumber(real ?? fc.grid) : []), [fc, real]);
  // the edited grid belongs to one race and one field; until it matches both, show the saved or projected grid
  const [mine, setMine] = useState<{ key: string; base: Entry[]; order: Entry[] } | null>(null);
  const fromLink = useMemo(() => gridFromCodes(shared, base), [shared, base]);
  const order = useMemo(() => (mine && mine.key === key && mine.base === base ? mine.order : fromLink ?? loadGrid(key, base) ?? base), [mine, key, base, fromLink]);
  const setOrder = (o: Entry[]) => setMine({ key, base, order: o });
  const [note, setNote] = useState<string | undefined>();
  const [mover, setMover] = useState("");
  const [slot, setSlot] = useState(1);

  useEffect(() => setNote(fromLink ? "Someone shared this grid with you. Change anything; your version saves in this browser." : undefined), [key, fromLink]);

  const colors = driverColors(index);
  if (!race) return <section><LabTabs on="grid" /><p className="sub">No races left on the calendar in our data.</p></section>;
  if (!model || !order.length) return <section><LabTabs on="grid" /><p className="sub">Loading the podium model…</p></section>;

  const change = (next: Entry[], msg?: string) => {
    const n = renumber(next);
    setOrder(n);
    saveGrid(key, n);
    setNote(msg);
  };
  const preset = (kind: "projected" | "reverse" | "shuffle") => {
    if (kind === "projected") { saveGrid(key, null); setOrder(base); return setNote(real ? "Back to the real starting grid." : "Back to the projected grid."); }
    if (kind === "reverse") return change([...base].reverse(), "Reversed: the slowest qualifiers start at the front.");
    const xs = [...order];
    for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; }
    change(xs, "Shuffled. Tap two cars to swap them, or place a driver below.");
  };
  const place = () => {
    const from = order.findIndex((e) => e.driver === mover);
    if (from < 0) return;
    const xs = [...order];
    const [d] = xs.splice(from, 1);
    xs.splice(slot - 1, 0, d);
    change(xs, `${mover} placed on P${slot}. Everyone between moved one slot.`);
  };

  const mobility = model.mobility(race.circuit, race.location);
  const preds = model.predict(order, mobility);
  const top = [...preds].sort((a, b) => b.p - a.p).slice(0, 3);
  const locations = Object.fromEntries(index.races.map((r) => [r.circuit, r.location]));
  const profName = strat ? findProfile(strat, race, locations) : undefined;
  const prof = profName && strat ? strat[profName] : undefined;
  const basis = basisFor(race, index.weekendGrid, now, fc?.stage);
  const choose = (k: string) => { window.location.hash = `#/lab/grid/${k}`; };

  return (
    <section className="wk gl">
      <Hero
        circuit={race.circuit}
        title="Grid Lab"
        subtitle={`${race.year} · Round ${race.round} · ${race.race} · ${formatDay(race.sessions.race!.slice(0, 10))}`}
        aside={
          <div className="glass glpick">
            <LabTabs on="grid" />
            <label className="k" htmlFor="gl-race">Race</label>
            <select id="gl-race" value={key} onChange={(e) => choose(e.target.value)}>
              {[...new Set(races.map((r) => r.year))].map((y) => (
                <optgroup key={y} label={String(y)}>
                  {races.filter((r) => r.year === y).map((r) => <option key={raceKey(r)} value={raceKey(r)}>R{r.round} {r.race}</option>)}
                </optgroup>
              ))}
            </select>
            <BasisTag basis={basis} />
            <p>{basis === "grid" ? "Starts from the real grid. Move anyone you like." : basis === "practice" ? "Practice is in. The projected grid and the odds lean on this weekend's pace." : basis === "testing" ? "The projected grid and the odds blend last season's form with testing pace. The starting order is your call." : `No car has run yet, so the starting order is your call. The odds use each team's ${race.year - 1} form.`}</p>
          </div>
        }
        dock={top.map((p, i) => (
          <div className="glass dc" key={p.driver} data-testid="gl-top">
            <div className="k"><span>{["Most likely on the podium", "Second most likely", "Third most likely"][i]}</span><span>from P{p.grid}</span></div>
            <span className="big">{pct(p.p)}</span>
            <div className="who">
              <span className="ring" style={{ ["--tc" as string]: colors[p.driver]?.color ?? "#888" }}>{p.driver}</span>
              <span className="nm"><b>{model.displayName(p.driver)}</b><small>{p.team} · usual from P{p.grid}: {pct(p.baseline)}</small></span>
            </div>
          </div>
        ))}
      />

      <section className="band" aria-labelledby="gl-grid-h">
        <div className="wrapx sh">
          <div>
            <h2 id="gl-grid-h">Your grid</h2>
            <p>Start from a preset, tap two cars to swap them, or put one driver on any slot. Your grid for each race stays saved in this browser.</p>
          </div>
        </div>
        <div className="wrapx gltools">
          <div className="seg" role="group" aria-label="Start from">
            <button className="ghost" onClick={() => preset("projected")}>{real ? "Real grid" : "Projected"}</button>
            <button className="ghost" onClick={() => preset("reverse")}>Reverse</button>
            <button className="ghost" onClick={() => preset("shuffle")}>Shuffle</button>
          </div>
          <div className="placer">
            <label>Put <select aria-label="Driver" value={mover} onChange={(e) => setMover(e.target.value)}>
              <option value="">driver…</option>
              {[...order].sort((a, b) => a.driver.localeCompare(b.driver)).map((e) => <option key={e.driver} value={e.driver}>{e.driver} · {e.team}</option>)}
            </select></label>
            <label>on <select aria-label="Slot" value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
              {order.map((_, i) => <option key={i} value={i + 1}>P{i + 1}</option>)}
            </select></label>
            <button className="btn" disabled={!mover} onClick={place}>Place</button>
          </div>
        </div>
        <GridBuilder key={key} model={model} entries={base} colors={colors} mobility={mobility} value={order} onChange={(n) => change(n)} note={note} />
        <div className="wrapx"><ShareTake race={race.race} raceKey={key} sub={`${race.year} · Round ${race.round} · ${formatDay(race.sessions.race!.slice(0, 10))}`} order={order} preds={preds} colors={colors} photo={circuitPhoto(race.circuit).src} /></div>
      </section>

      <section className="band" aria-labelledby="gl-odds-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="gl-odds-h">Podium and strategy</h2>
              <p>Who the model puts on the podium from your grid, and the plans that have worked at {race.circuit}.</p>
            </div>
          </div>
          <div className="two">
            <Podium preds={preds} colors={colors} />
            <Plans prof={prof} />
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="gl-circuit-h">
        <div className="wrapx">
          <div className="sh"><div><h2 id="gl-circuit-h">{race.circuit}</h2><p>How much the grid order moves here.</p></div></div>
          <Circuit next={race} mobility={mobility} avg={model.mobilityAvg()} prof={prof} />
        </div>
      </section>
    </section>
  );
}
