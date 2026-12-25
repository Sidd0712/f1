import type { SiteIndex } from "../data";
import type { PodiumModel } from "../model/podium";
import { Hero } from "../components/Hero";
import { formatDay } from "../components/Shell";
import { Skeleton } from "../components/Skeleton";
import { TrackOutline } from "./SeasonBrowser";
import { driverColors } from "./Weekend";
import { NAME, findProfile, type Profile } from "./Lab";
import { usualPlanLabel } from "../strategy";
import { fullCalendar } from "../season/calendar";
import { downloadIcs } from "../season/ics";
import { forecaster, type Pace } from "../season/pace";
import { aheadYear, expectedPodiums, seasonCalls, testingPhase, type Basis, type Phase, type RaceCall } from "../season/forecast";
import "./weekend.css";
import "./ahead.css";
import { placeName, shortTeam } from "../names";
import { ordinal, TitleOdds, titlePct, useChampionship } from "./TitleOdds";
import { MinePicker } from "../components/MinePicker";
import { useMine } from "../mine";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const day = (iso: string | null) => (iso ? formatDay(iso.slice(0, 10)) : "");
const short = (iso: string | null) => (iso ? new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
const GREY = "#888";

const BASIS: Record<Basis, { label: string; tone: string }> = {
  form: { label: "Low confidence · last season's form", tone: "low" },
  testing: { label: "Medium-low · testing pace", tone: "mid" },
  practice: { label: "Medium · practice pace", tone: "hi" },
  grid: { label: "Grid set · locked in the Scorecard", tone: "set" },
  done: { label: "Raced", tone: "done" },
};

export function BasisTag({ basis, short = false }: { basis: Basis; short?: boolean }) {
  const b = BASIS[basis];
  return <span className={`basis ${b.tone}`}><i aria-hidden="true" />{short ? b.label.split(" · ")[0] : b.label}</span>;
}

function phaseLine(ph: Phase, prev: number, pace: Pace | null | undefined, year: number): string {
  const t = pace?.year === year ? pace.testing : null;
  if (pace?.weekend && pace.year === year) return `Practice for the ${pace.weekend.race} is in (${pace.weekend.sessions.join(", ")}), on top of testing and ${prev} form. Later races still lean on testing.`;
  if (t) return `${t.sessions.length} testing day${t.sessions.length === 1 ? "" : "s"} of lap times are in, blended with ${prev} form. Testing hides fuel loads and engine modes, so it only moves the calls part of the way.`;
  if (ph.kind === "before") return `No ${prev + 1} car has run yet, so every call here comes from ${prev} form: who qualified where, team race results and teammate gaps. Testing starts in ${ph.place} on ${day(ph.from)}, in ${ph.days} day${ph.days === 1 ? "" : "s"}.`;
  if (ph.kind === "testing") return `Testing is running in ${ph.place}. Lap times aren't in the model yet, so these calls still come from ${prev} form.`;
  if (ph.kind === "after") return `Testing is done, but its lap times aren't in the model yet, so these calls still come from ${prev} form.`;
  return `These calls come from ${prev} form until the cars run.`;
}

export function Season({ index, model, now = new Date(), strat = null, pace = null }: { index: SiteIndex; model: PodiumModel | null; now?: Date; strat?: Record<string, Profile> | null; pace?: Pace | null }) {
  const cal = fullCalendar(index.calendar);
  const year = aheadYear(cal, now);
  const mine = useMine(); // above the early returns: the model can arrive after the first render
  const fc = year && model ? forecaster(model, pace) : null;
  const calls = fc && year ? seasonCalls(fc, cal, year, index.weekendGrid, now) : [];
  const nextCall = calls.find((c) => c.basis !== "done") ?? calls[0];
  const odds = useChampionship(calls, index.standings, fc && nextCall ? fc(nextCall.race).doubt : undefined);
  if (!year) return <section><p className="sub">No future races in our data yet. The next calendar shows up here once it's published.</p></section>;
  if (!model) return <Skeleton />;
  const testing = pace?.year === year ? pace.testing : null;
  const weekend = pace?.year === year ? pace.weekend : null;
  const tGap = new Map(testing?.teams.map((t) => [t.team, t]) ?? []);
  // testing and practice columns only earn their place once some lap times are in
  const running = !!(testing || weekend);
  const wGap = new Map(weekend?.teams.map((t) => [t.team, t]) ?? []);
  const headStage = calls.find((c) => c.basis !== "done")?.basis ?? "form";
  const conf = headStage === "practice" || headStage === "grid" ? "Medium" : headStage === "testing" ? "Medium-low" : "Low";
  const left = calls.filter((c) => c.basis !== "done");
  const allExp = expectedPodiums(calls);
  const exp = allExp.slice(0, 10);
  const colors = driverColors(index, model);
  const ph = testingPhase(year, now);
  const first = calls[0], last = calls[calls.length - 1];
  const prevIds = new Set(index.calendar.filter((c) => c.year === year - 1).map((c) => c.circuitId));
  const fresh = calls.filter((c) => prevIds.size && !prevIds.has(c.race.circuitId)).map((c) => placeName(c.race.location));
  // when every race rests on the same evidence, say it once instead of on 24 rows
  const sameCall = calls.length > 1 && calls.every((c) => c.basis === calls[0].basis && c.basis !== "grid");
  const sprints = calls.filter((c) => c.race.sessions.sprint).length;
  // rank teams by what the model expects over the season, not by the last few races alone
  const teamPods = new Map<string, number>();
  for (const d of allExp) teamPods.set(d.team, (teamPods.get(d.team) ?? 0) + d.podiums);
  const teams = [...model.teamForm()].sort((a, b) => (teamPods.get(b.team) ?? 0) - (teamPods.get(a.team) ?? 0) || (b.pace ?? -1) - (a.pace ?? -1));
  const maxPace = Math.max(...teams.map((t) => t.pace ?? 0), 1);
  const lineup = (team: string) => left[0]?.preds.filter((p) => p.team === team).map((p) => p.driver) ?? [];
  const fav = odds?.drivers[0];
  const myOdds = mine ? odds?.drivers.find((d) => d.driver === mine.driver) : undefined;
  const avg = model.mobilityAvg();
  const locations = Object.fromEntries(index.races.map((r) => [r.circuit, r.location]));
  const profileFor = (c: RaceCall) => { const n = strat ? findProfile(strat, c.race, locations) : undefined; return n && strat ? strat[n] : undefined; };

  return (
    <section className="wk ahead">
      <Hero
        circuit={first.race.circuit}
        title={String(year)}
        subtitle={`${calls.length} rounds · ${short(first.race.sessions.race)} to ${day(last.race.sessions.race)} · ${sprints} sprint weekends`}
        aside={
          <div className="glass">
            <div className="k"><span>How sure we are</span></div>
            <p className={`conf ${conf === "Low" ? "" : "mid"}`}>{conf}</p>
            <p>{phaseLine(ph, year - 1, pace, year)}</p>
          </div>
        }
        dock={[
          <div className="glass dc" key="fav">
            <div className="k"><span>{odds?.decided ? `${year} champion` : "Title favourite"}</span><span>{odds ? (odds.fromRound ? `${odds.racesLeft} races left` : "Before round 1") : ""}</span></div>
            {fav ? (
              <>
                <span className="big">{titlePct(fav.title)}<small>title chance · {Math.round(fav.lo)}–{Math.round(fav.hi)} pts</small></span>
                <div className="who"><span className="ring" style={{ ["--tc" as string]: colors[fav.driver]?.color ?? GREY }}>{fav.driver}</span><span className="nm"><b>{model.displayName(fav.driver)}</b><small>{fav.team}</small></span></div>
              </>
            ) : <span className="big">–<small>playing out the season</small></span>}
          </div>,
          <div className="glass dc" key="first">
            <div className="k"><span>Opening race</span><span>Round 1</span></div>
            <span className="big">{short(first.race.sessions.race)}</span>
            <p>{first.race.race}, {placeName(first.race.location)}.{ph.kind === "before" ? ` Testing ${short(ph.from)} in ${ph.place}.` : ""}</p>
          </div>,
          myOdds && myOdds.driver !== fav?.driver ? (
          <div className="glass dc" key="mine">
            <div className="k"><span>Your driver</span><span>{ordinal(odds!.drivers.indexOf(myOdds) + 1)} favourite</span></div>
            <span className="big">{titlePct(myOdds.title)}<small>title chance · {Math.round(myOdds.lo)}–{Math.round(myOdds.hi)} pts</small></span>
            <div className="who"><span className="ring" style={{ ["--tc" as string]: colors[myOdds.driver]?.color ?? GREY }}>{myOdds.driver}</span><span className="nm"><b>{model.displayName(myOdds.driver)}</b><small>{myOdds.team}</small></span></div>
          </div>
          ) : (
          <div className="glass dc" key="new">
            <div className="k"><span>Not raced in {year - 1}</span></div>
            <span className="big">{fresh.length}<small>venue{fresh.length === 1 ? "" : "s"}</small></span>
            <p>{fresh.length ? fresh.join(", ") : "Same venues as last season."}</p>
          </div>
          ),
        ]}
      />

      <TitleOdds odds={odds} displayName={(c) => model.displayName(c)} colors={colors} year={year} picker={<MinePicker index={index} name={(c) => model.displayName(c)} roster={calls[0]?.preds} />} />

      <section className="band" aria-labelledby="cars-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="cars-h">Car performance</h2>
              <p>{testing ? `Where each team stands: ${year - 1} form next to testing${weekend ? " and this weekend's practice" : ""}. Testing and practice gaps are % slower than the quickest team, half best lap and half long-run pace.` : `Where each team stands going in. Today that's ${year - 1} form only. Testing and practice lap times join once the cars run.`} <a href="#/testing">{testing ? "Testing in full" : `How testing works, and how ${year - 1}'s went`}</a></p>
            </div>
          </div>
          <div className={`panel cars${running ? "" : " pre"}`} role="table" aria-label="Car performance">
            <div className="cr head" role="row">
              <span role="columnheader">Team</span>
              <span role="columnheader">Form · last 4 races</span>
              <span role="columnheader">Qualifying gap</span>
              {running && <span role="columnheader">Testing</span>}
              {running && <span role="columnheader">{weekend ? `Practice · ${weekend.race.replace(/ Grand Prix$/, "")}` : "Practice"}</span>}
            </div>
            {teams.map((t, i) => {
              const c = colors[lineup(t.team)[0]]?.color ?? GREY;
              return (
                <div className="cr" role="row" key={t.team}>
                  <span role="cell" className="tm"><b className="rk">{i + 1}</b><i style={{ background: c }} /><span><b>{t.team}</b><small>{lineup(t.team).join(" · ")}</small></span></span>
                  <span role="cell" className="pace"><span className="pb"><i style={{ width: `${((t.pace ?? 0) / maxPace) * 100}%`, background: c }} /></span><b>{t.pace?.toFixed(1) ?? "–"}</b></span>
                  <span role="cell" className="num">{t.quali != null ? `${t.quali.toFixed(2)}%` : "–"}</span>
                  {running && (tGap.get(t.team) ? <span role="cell" className="num gapc">+{tGap.get(t.team)!.gap.toFixed(2)}%</span> : <span role="cell" className="wait">–</span>)}
                  {running && (wGap.get(t.team) ? <span role="cell" className="num gapc">+{wGap.get(t.team)!.gap.toFixed(2)}%</span> : <span role="cell" className="wait">–</span>)}
                </div>
              );
            })}
          </div>
          <p className="tt-foot">Ranked by expected podiums. Form scores each car's last 4 finishes, 21 for a win down to 1 for 20th. Qualifying gap is the average distance to pole.</p>
        </div>
      </section>

      <section className="band" aria-labelledby="exp-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="exp-h">Podiums over the season</h2>
              <p>Each driver's podium chances added up across the {left.length} races still to run, with the range we'd expect 9 times in 10 from race-to-race luck alone. Before testing, not knowing how fast the {year} cars are makes the real range wider.</p>
            </div>
          </div>
          <ul className="podlist explist">
            {exp.map((d) => (
              <li key={d.driver}>
                <span className="who"><i style={{ background: colors[d.driver]?.color ?? GREY }} /><b>{d.driver}</b><small>{shortTeam(d.team)}</small></span>
                <span className="bar"><i style={{ width: `${(d.podiums / Math.max(left.length, 1)) * 100}%` }} /><em className="rg" style={{ left: `${(d.range[0] / Math.max(left.length, 1)) * 100}%`, width: `${((d.range[1] - d.range[0]) / Math.max(left.length, 1)) * 100}%` }} /></span>
                <b className="v">{d.podiums.toFixed(1)}<small>{d.range[0]}–{d.range[1]}</small></b>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band" aria-labelledby="races-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="races-h">Every race</h2>
              <p>{testing ? "Testing shows how quick each car is, not how it suits a circuit, so races without practice share one set of odds." : `Until the ${year} cars run, every track gets the same podium odds.`} Below is what already differs race to race{sameCall ? `; every call is ${BASIS[calls[0].basis].label.split(" · ")[0].toLowerCase()} for now` : ""}. Each race gets its own call once its grid is set.</p>
            </div>
            <button type="button" className="ics-btn" onClick={() => downloadIcs(calls.map((c) => c.race))}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              Add {calls.length} races to calendar
            </button>
          </div>
          <ol className={`rlist${sameCall ? " same" : ""}`}>{calls.map((c) => <RaceRow key={c.race.round} c={c} avg={avg} prof={profileFor(c)} colors={colors} tag={!sameCall} guide={index.races.find((x) => x.hasLaps && x.location === c.race.circuitId)?.location} />)}</ol>
        </div>
      </section>
    </section>
  );
}

function RaceRow({ c, avg, prof, colors, tag = true, guide }: { guide?: string; c: RaceCall; avg: number | null; prof?: Profile; colors: Record<string, { color: string }>; tag?: boolean }) {
  const r = c.race;
  const ratio = c.mobility != null && avg ? c.mobility / avg : null;
  return (
    <li className={`rr ${c.basis}`} data-testid="race-card">
      <span className="rd"><b>R{r.round}</b><small>{short(r.sessions.race)}</small></span>
      <span className="nm">
        <b>{guide ? <a href={`#/circuits/${guide}`}>{r.race.replace(/ Grand Prix$/, "")}</a> : r.race.replace(/ Grand Prix$/, "")}</b>
        <small>{placeName(r.location)}{r.sessions.sprint && <em className="chip-s">Sprint</em>}{c.atRisk && <em className="chip-s risk" title="Flagged as uncertain when the calendar came out">Date at risk</em>}</small>
      </span>
      <TrackOutline circuit={r.circuit} className="rr-o" />
      <span className="mv"><small>Overtaking</small><b>{ratio != null ? `${ratio.toFixed(1)}×` : "–"}</b></span>
      <span className="pl"><small>Usual plan</small><b>{usualPlanLabel(prof, (seq) => seq.split("-").map((x) => NAME[x] ?? x).join(" → "))}</b></span>
      {tag && <span className="cl">
        {c.basis === "grid" ? (
          <span className="top3">{c.top.map((p) => <span key={p.driver}><i style={{ background: colors[p.driver]?.color ?? GREY }} />{p.driver} {pct(p.p)}</span>)}</span>
        ) : <BasisTag basis={c.basis} short />}
      </span>}
      {c.basis !== "done" ? <a href={`#/lab/grid/${r.year}-${r.round}`} aria-label={`Build a grid for the ${r.race}`}>Build a grid</a> : <span />}
    </li>
  );
}
