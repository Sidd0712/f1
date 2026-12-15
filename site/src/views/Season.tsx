import type { SiteIndex } from "../data";
import type { PodiumModel } from "../model/podium";
import { Hero } from "../components/Hero";
import { formatDay } from "../components/Shell";
import { Skeleton } from "../components/Skeleton";
import { TrackOutline } from "./SeasonBrowser";
import { driverColors } from "./Weekend";
import { NAME, findProfile, type Profile } from "./Lab";
import { fullCalendar } from "../season/calendar";
import { aheadYear, expectedPodiums, seasonCalls, testingPhase, type Basis, type Phase, type RaceCall } from "../season/forecast";
import "./weekend.css";
import "./ahead.css";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const day = (iso: string | null) => (iso ? formatDay(iso.slice(0, 10)) : "");
const short = (iso: string | null) => (iso ? new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
const GREY = "#888";

const BASIS: Record<Basis, { label: string; tone: string }> = {
  form: { label: "Low confidence · last season's form", tone: "low" },
  grid: { label: "Grid set · locked in the Scorecard", tone: "set" },
  done: { label: "Raced", tone: "done" },
};

export function BasisTag({ basis, short = false }: { basis: Basis; short?: boolean }) {
  const b = BASIS[basis];
  return <span className={`basis ${b.tone}`}><i aria-hidden="true" />{short ? b.label.split(" · ")[0] : b.label}</span>;
}

function phaseLine(ph: Phase, prev: number): string {
  if (ph.kind === "before") return `No ${prev + 1} car has run yet, so every call here comes from ${prev} form: who qualified where, team race results and teammate gaps. Testing starts in ${ph.place} on ${day(ph.from)}, in ${ph.days} day${ph.days === 1 ? "" : "s"}.`;
  if (ph.kind === "testing") return `Testing is running in ${ph.place}. Lap times aren't in the model yet, so these calls still come from ${prev} form.`;
  if (ph.kind === "after") return `Testing is done, but its lap times aren't in the model yet, so these calls still come from ${prev} form.`;
  return `These calls come from ${prev} form until the cars run.`;
}

export function Season({ index, model, now = new Date(), strat = null }: { index: SiteIndex; model: PodiumModel | null; now?: Date; strat?: Record<string, Profile> | null }) {
  const cal = fullCalendar(index.calendar);
  const year = aheadYear(cal, now);
  if (!year) return <section><p className="sub">No future races in our data yet. The next calendar shows up here once it's published.</p></section>;
  if (!model) return <Skeleton />;
  const calls = seasonCalls(model, cal, year, index.weekendGrid, now);
  const left = calls.filter((c) => c.basis !== "done");
  const exp = expectedPodiums(calls).slice(0, 10);
  const colors = driverColors(index);
  const ph = testingPhase(year, now);
  const first = calls[0], last = calls[calls.length - 1];
  const prevIds = new Set(index.calendar.filter((c) => c.year === year - 1).map((c) => c.circuitId));
  const fresh = calls.filter((c) => prevIds.size && !prevIds.has(c.race.circuitId)).map((c) => c.race.location);
  const sprints = calls.filter((c) => c.race.sessions.sprint).length;
  const teams = model.teamForm();
  const maxPace = Math.max(...teams.map((t) => t.pace ?? 0), 1);
  const lineup = (team: string) => left[0]?.preds.filter((p) => p.team === team).map((p) => p.driver) ?? [];
  const lead = exp[0];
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
            <p className="conf">Low</p>
            <p>{phaseLine(ph, year - 1)}</p>
          </div>
        }
        dock={[
          lead && (
            <div className="glass dc" key="lead">
              <div className="k"><span>Most podiums expected</span><span>{left.length} races left</span></div>
              <span className="big">{lead.podiums.toFixed(1)}<small>podiums</small></span>
              <div className="who"><span className="ring" style={{ ["--tc" as string]: colors[lead.driver]?.color ?? GREY }}>{lead.driver}</span><span><b>{lead.team}</b></span></div>
            </div>
          ),
          <div className="glass dc" key="first">
            <div className="k"><span>Opening race</span><span>Round 1</span></div>
            <span className="big">{short(first.race.sessions.race)}</span>
            <p>{first.race.race}, {first.race.location}.{ph.kind === "before" ? ` Testing ${short(ph.from)} in ${ph.place}.` : ""}</p>
          </div>,
          <div className="glass dc" key="new">
            <div className="k"><span>Not raced in {year - 1}</span></div>
            <span className="big">{fresh.length}<small>venue{fresh.length === 1 ? "" : "s"}</small></span>
            <p>{fresh.length ? fresh.join(", ") : "Same venues as last season."}</p>
          </div>,
        ]}
      />

      <section className="band" aria-labelledby="cars-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="cars-h">Car performance</h2>
              <p>Where each team stands going in. Today that's {year - 1} form only. Testing and practice lap times join once the cars run.</p>
            </div>
          </div>
          <div className="panel cars" role="table" aria-label="Car performance">
            <div className="cr head" role="row">
              <span role="columnheader">Team</span>
              <span role="columnheader">{year - 1} race results</span>
              <span role="columnheader">Qualifying gap</span>
              <span role="columnheader">Testing</span>
              <span role="columnheader">Practice</span>
            </div>
            {teams.map((t, i) => {
              const c = colors[lineup(t.team)[0]]?.color ?? GREY;
              return (
                <div className="cr" role="row" key={t.team}>
                  <span role="cell" className="tm"><b className="rk">{i + 1}</b><i style={{ background: c }} /><span><b>{t.team}</b><small>{lineup(t.team).join(" · ")}</small></span></span>
                  <span role="cell" className="pace"><span className="pb"><i style={{ width: `${((t.pace ?? 0) / maxPace) * 100}%`, background: c }} /></span><b>{t.pace?.toFixed(1) ?? "–"}</b></span>
                  <span role="cell" className="num">{t.quali != null ? `${t.quali.toFixed(2)}%` : "–"}</span>
                  <span role="cell" className="wait">{ph.kind === "before" ? `From ${short(ph.from)}` : "Not in yet"}</span>
                  <span role="cell" className="wait">Race weekends</span>
                </div>
              );
            })}
          </div>
          <p className="foot">Race results: the team's recent average finishing score per car, higher is better. Qualifying gap: how far off pole the team's cars were on average.</p>
        </div>
      </section>

      <section className="band" aria-labelledby="exp-h">
        <div className="wrapx">
          <div className="sh">
            <div>
              <h2 id="exp-h">Podiums over the season</h2>
              <p>Each driver's podium chances added up across the {left.length} races still to run. It's an expected count, not a guarantee.</p>
            </div>
          </div>
          <ul className="podlist explist">
            {exp.map((d) => (
              <li key={d.driver}>
                <span className="who"><i style={{ background: colors[d.driver]?.color ?? GREY }} /><b>{d.driver}</b><small>{d.team}</small></span>
                <span className="bar"><i style={{ width: `${(d.podiums / Math.max(left.length, 1)) * 100}%` }} /></span>
                <b className="v">{d.podiums.toFixed(1)}</b>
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
              <p>Until the {year} cars run, the model gives the same podium odds at every track: it knows each team's {year - 1} form, not how a car suits a circuit. What already differs race to race is below. Each race gets its own call once its grid is set. Open any race in Grid Lab to try your own grid.</p>
            </div>
          </div>
          <ol className="rlist">{calls.map((c) => <RaceRow key={c.race.round} c={c} avg={avg} prof={profileFor(c)} colors={colors} />)}</ol>
        </div>
      </section>
    </section>
  );
}

function RaceRow({ c, avg, prof, colors }: { c: RaceCall; avg: number | null; prof?: Profile; colors: Record<string, { color: string }> }) {
  const r = c.race;
  const ratio = c.mobility != null && avg ? c.mobility / avg : null;
  const plan = prof?.plans[0];
  return (
    <li className={`rr ${c.basis}`} data-testid="race-card">
      <span className="rd"><b>R{r.round}</b><small>{short(r.sessions.race)}</small></span>
      <span className="nm">
        <b>{r.race.replace(/ Grand Prix$/, "")}</b>
        <small>{r.location}{r.sessions.sprint && <em className="chip-s">Sprint</em>}{c.atRisk && <em className="chip-s risk" title="Flagged as uncertain when the calendar came out">Date at risk</em>}</small>
      </span>
      <TrackOutline circuit={r.circuit} className="rr-o" />
      <span className="mv"><small>Overtaking</small><b>{ratio != null ? `${ratio.toFixed(1)}×` : "–"}</b></span>
      <span className="pl"><small>Usual plan</small><b>{!plan ? "No history" : /[IW]/.test(plan.seq) ? "Only wet races on record" : plan.seq.split("-").map((x) => NAME[x] ?? x).join(" → ")}</b></span>
      <span className="cl">
        {c.basis === "grid" ? (
          <span className="top3">{c.top.map((p) => <span key={p.driver}><i style={{ background: colors[p.driver]?.color ?? GREY }} />{p.driver} {pct(p.p)}</span>)}</span>
        ) : <BasisTag basis={c.basis} short />}
      </span>
      {c.basis !== "done" ? <a href={`#/lab/grid/${r.year}-${r.round}`} aria-label={`Build a grid for the ${r.race}`}>Build a grid</a> : <span />}
    </li>
  );
}
