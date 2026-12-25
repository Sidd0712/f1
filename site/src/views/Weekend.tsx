import { useMemo, useState } from "react";
import { Term } from "../components/Term";
import type { CalendarEntry, SiteIndex } from "../data";
import type { Entry, PodiumModel, Pred } from "../model/podium";
import { GridBuilder } from "../components/GridBuilder";
import { Hero } from "../components/Hero";
import { formatDay } from "../components/Shell";
import { TrackOutline } from "./SeasonBrowser";
import { COLOR, NAME, findProfile, type Profile } from "./Lab";
import { ChanceSplit, MODEL_HELP, slotHelp } from "../components/Chance";
import { outcomes } from "../model/outcomes";
const OUTCOME_HELP = "Worked out from our podium chances: we run the race 12,000 times with each car's strength set so its podium odds match ours, and a 7% chance of retiring. An estimate, not a separately tested model.";
import { Info } from "../components/Info";
import { Doors } from "../components/Doors";
import { Glance } from "../weekend/Glance";
import { conditionLines, isThin, racesWord, sampleSize, usualPlanLabel } from "../strategy";
const seqName = (seq: string) => seq.split("-").map((c) => NAME[c] ?? c).join(" → ");
import { markWatched, weekendState } from "../weekend/state";
import { SeasonWrap } from "./SeasonWrap";
import { fullCalendar } from "../season/calendar";
import { forecaster, type Pace } from "../season/pace";
import "./weekend.css";
import { PodiumCall } from "../weekend/PodiumCall";
import { placeName } from "../names";

type Colors = Record<string, { color: string; accent: string }>;

/** each driver's team colour; `model` settles who drives where now when a stand-in raced for two teams */
export function driverColors(index: SiteIndex, model?: PodiumModel | null): Colors {
  const years = Object.keys(index.teams).sort();
  const out: Colors = {};
  const teams = index.teams[years[years.length - 1]] ?? {};
  for (const t of Object.values(teams)) for (const d of t.drivers) out[d] = { color: t.color, accent: t.accent };
  for (const e of model?.projectedGrid() ?? []) if (teams[e.team]?.drivers.includes(e.driver)) out[e.driver] = { color: teams[e.team].color, accent: teams[e.team].accent };
  return out;
}

const day = (iso: string | null) => (iso ? formatDay(iso.slice(0, 10)) : "");
const pct = (v: number) => `${Math.round(v * 100)}%`;
const GREY = "#888";

export function Weekend({ index, model: baseModel, now = new Date(), strat = null, pace = null }: { index: SiteIndex; model: PodiumModel | null; now?: Date; strat?: Record<string, Profile> | null; pace?: Pace | null }) {
  const [, bump] = useState(0);
  const st = weekendState(fullCalendar(index.calendar), index.races, index.weekendGrid, now);
  const colors = driverColors(index, baseModel);

  if (st.kind === "gate") {
    const r = st.gated;
    return (
      <section className="wk">
        <Hero
          circuit={r.circuit}
          title={placeName(r.location)}
          subtitle={`${r.race} · ${formatDay(r.date)}`}
          aside={
            <div className="glass gatecard">
              <h2>Haven't watched the {r.race} yet?</h2>
              <p>Start at the grid and step through the race. Results, key moments and the podium stay hidden until you reach them.</p>
              <div className="row">
                <a className="btn" href={`#/replay/${r.slug}`}>Start at lap 0</a>
                <button className="ghost" onClick={() => { markWatched(r.slug); bump((n) => n + 1); }}>I've seen it</button>
              </div>
              <a className="gate-debrief" href={`#/scorecard/${r.slug}`} onClick={() => markWatched(r.slug)}>Seen it? Read the debrief</a>
            </div>
          }
        />
      </section>
    );
  }

  if (st.kind === "done") return <SeasonWrap index={index} now={now} />;

  const next = st.next;
  const subtitle = `${next.circuit} · Round ${next.round} · ${next.race} · race ${day(next.sessions.race)}`;
  const fc = baseModel ? forecaster(baseModel, pace)(next) : null;
  // once the grid is set, use the same model the Scorecard locks
  const model = fc ? (st.kind === "grid" ? fc.base : fc.model) : null;
  if (!model || !fc)
    return (
      <section className="wk">
        <Hero circuit={next.circuit} title={placeName(next.location)} subtitle={subtitle} />
        <p className="sub wrapx">Loading the podium model…</p>
      </section>
    );

  const mobility = model.mobility(next.circuit, next.location);
  const entries: Entry[] = st.kind === "grid" ? st.grid.grid : fc.grid;
  const preds = model.predict([...entries].sort((a, b) => a.grid - b.grid), mobility);
  const fav = [...preds].sort((a, b) => b.p - a.p)[0];
  const disagree = [...preds].sort((a, b) => Math.abs(b.p - b.baseline) - Math.abs(a.p - a.baseline)).slice(0, 3);
  const locations = Object.fromEntries(index.races.map((r) => [r.circuit, r.location]));
  const profName = strat ? findProfile(strat, next, locations) : undefined;
  const prof = profName && strat ? strat[profName] : undefined;
  const set = st.kind === "grid";
  const pole = [...entries].sort((a, b) => a.grid - b.grid)[0];

  return (
    <section className="wk">
      <Hero
        circuit={next.circuit}
        title={placeName(next.location)}
        subtitle={subtitle}
        aside={<Favourite p={fav} color={colors[fav.driver]?.color} set={set} name={model.displayName(fav.driver)} />}
        dock={disagree.map((p) => <Call key={p.driver} p={p} color={colors[p.driver]?.color} name={model.displayName(p.driver)} reason={model.reason(p.driver, p.team, p.p > p.baseline)} />)}
      />
      <Glance race={next} now={now} gridSet={set} pole={set && pole ? { code: pole.driver, name: model.displayName(pole.driver) } : null} favourite={{ code: fav.driver, p: fav.p }} />

      {st.last && (
        <a className="lastout wrapx" href={`#/scorecard/${st.last.slug}`}>
          <span><small>Last time out</small><b>{st.last.race}</b></span>
          <span className="go">What we said against what happened</span>
        </a>
      )}
      <section className="band" aria-labelledby="grid-h">
        <div className="wrapx sh">
          <div>
            <h2 id="grid-h">{set ? "Starting grid" : "Projected grid"}</h2>
            <p>
              {set ? "Qualifying is done. " : `Qualifying ${day(next.sessions.quali)}. Until then, the order comes from each driver's last four qualifying spots${fc.stage === "practice" ? ", moved toward this weekend's practice pace" : fc.stage === "testing" ? ", moved toward testing pace" : ""}. The chances stay closer together until the real grid is in. `}
              Tap any car to see why it's on that number. To move cars around, build your own grid in Grid Lab.
            </p>
          </div>
          <a className="btn" href={`#/lab/grid/${next.year}-${next.round}`}>Build your own grid</a>
        </div>
        <GridBuilder model={model} entries={entries} colors={colors} mobility={mobility} readOnly />
      </section>

      <section className="band" aria-labelledby="call-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="call-h">Your podium call</h2>
              <p>Call the top three before lights out and we'll grade you against our call after the flag. Send it to friends and the Scorecard keeps a league.</p>
            </div>
          </div>
          <PodiumCall race={`${next.year}-${next.round}`} raceName={next.race} preds={preds} colors={colors} name={(c) => model.displayName(c)} lockAt={next.sessions.race} now={now} />
        </div>
      </section>

      <section className="band" aria-labelledby="odds-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="odds-h">Strategy and odds</h2>
              <p>What has worked here before, and who the model puts on the podium from this grid.</p>
            </div>
            <a className="ghost" href={`#/preview/${next.year}-${next.round}`}>Race-week brief</a>
          </div>
          <div className="two">
            <Plans prof={prof} />
            <Podium preds={preds} colors={colors} />
          </div>
        </div>
      </section>
      <section className="band" aria-labelledby="circuit-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="circuit-h">{next.circuit}</h2>
              <p>How much the grid order moves here, and what the race usually looks like.</p>
            </div>
          </div>
          <Circuit next={next} mobility={mobility} avg={model.mobilityAvg()} prof={prof} />
        </div>
      </section>
      <Doors year={next.year} />

    </section>
  );
}

function Favourite({ p, color, set, name }: { p: Pred; color?: string; set: boolean; name: string }) {
  return (
    <div className="glass">
      <div className="k"><span>Favourite for the podium</span><span>{set ? "from the real grid" : "projected grid"}</span></div>
      <div className="who">
        <span className="ring" style={{ ["--tc" as string]: color ?? GREY }}>{p.driver}</span>
        <span className="nm"><b>{name}</b><small>{p.team} · starts P{p.grid}</small></span>
      </div>
      <ChanceSplit p={p.p} baseline={p.baseline} grid={p.grid} />
    </div>
  );
}

function Call({ p, color, reason, name }: { p: Pred; color?: string; reason: string; name: string }) {
  const diff = Math.round((p.p - p.baseline) * 100);
  return (
    <div className="glass dc" data-testid="disagree" data-code={p.driver}>
      <div className="k"><span>{diff > 0 ? "Better" : "Worse"} than the usual from P{p.grid}<Info label="this card">{`Podium chance ${pct(p.p)}, against ${pct(p.baseline)} for an average car starting P${p.grid}. ${slotHelp(p.grid)}`}</Info></span><span>Usual {pct(p.baseline)}</span></div>
      <span className="big">{pct(p.p)}<small className={diff > 0 ? "up" : "dn"}>{diff > 0 ? "+" : "−"}{Math.abs(diff)} vs usual</small></span>
      <div className="who">
        <span className="ring" style={{ ["--tc" as string]: color ?? GREY }}>{p.driver}</span>
        <span className="nm"><b>{name}</b><small>{p.team} · P{p.grid}</small></span>
      </div>
      <p>{reason}</p>
    </div>
  );
}

export function Circuit({ next, mobility, avg, prof }: { next: CalendarEntry; mobility: number | null; avg: number | null; prof?: Profile }) {
  const ratio = mobility != null && avg ? mobility / avg : null;
  const stops = prof ? Object.entries(prof.stops).sort((a, b) => b[1] - a[1])[0] : undefined;
  const plan = prof?.plans[0];
  return (
    <div className="trackgrid">
      <div className="map">
        <TrackOutline circuit={next.circuit} className="outline" />
      </div>
      <div className="facts">
        {ratio != null && (
          <div className="fact">
            <span className="k">Overtaking here</span>
            <b className="big">{ratio.toFixed(1)}<small>× avg</small></b>
            <p>{ratio >= 1.1 ? "Grid order moves more here than at most tracks, so a bad start can be undone." : ratio <= 0.9 ? "Grid order moves less here than at most tracks, so qualifying matters more." : "About as much movement through the field as an average track."}</p>
          </div>
        )}
        {prof && (
          <div className="fact">
            <span className="k">Race distance</span>
            <b className="big">{prof.laps}<small>laps</small></b>
            <p>{racesWord(prof.races)} here in our data, {prof.years[0]}–{prof.years[1]}{prof.wet?.years?.length ? `, ${prof.wet.years.length} of them wet` : ""}.</p>
          </div>
        )}
        {stops && (
          <div className="fact">
            <span className="k">Usual stops</span>
            <b className="big">{stops[0]}<small>stop{stops[0] === "1" ? "" : "s"}</small></b>
            <p>{pct(stops[1])} of top-10 finishers{prof?.dryRaces != null ? " in dry races" : ""}.</p>
          </div>
        )}
        {prof && (
          <div className="fact">
            <span className="k">Most used plan · dry</span>
            <b className="mid">{usualPlanLabel(prof, seqName)}</b>
            <p>{plan ? `${pct(plan.share)} of top-10 finishers${plan.races != null ? `, in ${racesWord(plan.races)}` : ""}.` : "No dry race here yet."}{isThin(prof) && plan ? ` Only ${racesWord(sampleSize(prof))} to go on.` : ""}</p>
          </div>
        )}
        {conditionLines(prof).filter((c) => c.k === "Safety car" || c.k === "A pit stop costs").map((c) => (
          <div className="fact" key={c.k}>
            <span className="k"><Term id={c.k === "Safety car" ? "safety-car" : "pit-loss"}>{c.k}</Term></span>
            <b className="big">{c.v.replace(/ s$/, "")}<small>{c.v.endsWith(" s") ? "seconds" : "of races"}</small></b>
            <p>{c.note}</p>
          </div>
        ))}
        {ratio == null && !prof && <p className="sub">No history for this circuit in our data yet.</p>}
      </div>
    </div>
  );
}

export function Plans({ prof }: { prof?: Profile }) {
  return (
    <div className="panel">
      <div className="ph"><h2>Plans that worked here</h2>{prof && <span className="meta">{prof.laps} laps · {racesWord(sampleSize(prof))}{prof.plans.length ? " in the dry" : ""}</span>}</div>
      {!prof && <p className="sub pad">No past races at this circuit in our data. The <a href="#/circuits">circuit guides</a> cover every other track.</p>}
      {prof && !prof.plans.length && <p className="sub pad">{usualPlanLabel(prof, seqName)}. Wet plans are in the <a href="#/circuits">circuit guide</a>.</p>}
      {prof?.plans.slice(0, 4).map((pl) => (
        <div className="plan" key={pl.seq}>
          <div className="plan-h"><b>{seqName(pl.seq)}</b><span>{pct(pl.share)} of top-10 finishers{pl.races != null ? ` · ${racesWord(pl.races)}` : ""}</span></div>
          <div className="stints" aria-hidden="true">
            {pl.stints.map((len, i) => <i key={i} style={{ flex: len, background: COLOR[pl.seq.split("-")[i]] ?? "var(--dim)" }}>{Math.round(len)}</i>)}
          </div>
        </div>
      ))}
    </div>
  );
}

const MODES = [
  { k: "win", label: "Win", help: "Chance of winning the race." },
  { k: "podium", label: "Podium", help: "" },
  { k: "top10", label: "Top 10", help: "Chance of finishing in the points, top 10." },
  { k: "points", label: "Points", help: "Championship points we expect from this race, on average (25 for a win down to 1 for 10th, no sprint)." },
] as const;
type Mode = (typeof MODES)[number]["k"];

export function Podium({ preds, colors }: { preds: Pred[]; colors: Colors }) {
  const [mode, setMode] = useState<Mode>("podium");
  const odds = useMemo(() => outcomes(preds.map((p) => p.p)), [preds]);
  const rows = preds.map((p, i) => ({ p, o: odds[i] })).sort((a, b) => b.o[mode] - a.o[mode]).slice(0, mode === "top10" || mode === "points" ? 12 : 8);
  const max = mode === "points" ? Math.max(...rows.map((r) => r.o.points), 1) : 1;
  const val = (v: number) => (mode === "points" ? v.toFixed(1) : pct(v));
  const help = mode === "podium" ? `${MODEL_HELP} The tick on each bar is the usual podium rate for that driver's grid slot.` : `${MODES.find((m) => m.k === mode)!.help} ${OUTCOME_HELP}`;
  return (
    <div className="panel">
      <div className="ph"><h2>{mode === "points" ? "Expected points" : `${MODES.find((m) => m.k === mode)!.label} chances`}<Info label="these odds">{help}</Info></h2>{mode === "podium" && <span className="meta">Tick = usual for the slot</span>}</div>
      <div className="oseg" role="tablist" aria-label="Odds">
        {MODES.map((m) => <button key={m.k} role="tab" aria-selected={mode === m.k} className={mode === m.k ? "on" : ""} onClick={() => setMode(m.k)}>{m.label}</button>)}
      </div>
      <ul className="podlist">
        {rows.map(({ p, o }) => (
          <li key={p.driver}>
            <span className="who"><i style={{ background: colors[p.driver]?.color ?? GREY }} /><b>{p.driver}</b><small>P{p.grid}</small></span>
            <span className="bar"><i style={{ width: `${(o[mode] / max) * 100}%` }} />{mode === "podium" && <em style={{ left: pct(p.baseline) }} />}</span>
            <b className="v">{val(o[mode])}</b>
          </li>
        ))}
      </ul>
      <p className="podnote">From the grid and recent form. The track only counts through how hard it is to overtake.</p>
    </div>
  );
}
