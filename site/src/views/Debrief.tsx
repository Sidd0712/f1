import { useEffect, useMemo, useState } from "react";
import { loadDebrief, loadMeta, loadResult, type Debrief as Data, type DebriefCall, type RaceMeta, type SiteIndex, type TeammateCall } from "../data";
import { Skeleton } from "../components/Skeleton";
import { formatDay } from "../components/Shell";
import { displayName } from "../model/podium";
import { outcomes } from "../model/outcomes";
import { GATE_DAYS, markWatched, readWatched } from "../weekend/state";
import { COLOR, NAME } from "./Lab";
import { secs } from "./Drivers";
import { RaceStory } from "./RaceStory";
import { RaceStewards } from "./Stewards";
import "./debrief.css";

const pct = (v: number) => (v > 0 && v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);
const place = (f: number | null) => (f == null ? "DNF" : `P${f}`);

type Who = { name: (d: string) => string; short: (d: string) => string; color: (d: string) => string };

function people(meta: RaceMeta | null): Who {
  const by = new Map((meta?.drivers ?? []).map((d) => [d.code, d]));
  return {
    name: (d) => displayName(d, by.get(d)?.name),
    short: (d) => displayName(d, by.get(d)?.name).split(" ").slice(-1)[0],
    color: (d) => by.get(d)?.color ?? "#8e8e93",
  };
}

const Dot = ({ c }: { c: string }) => <i className="db-dot" style={{ background: c }} aria-hidden="true" />;

/** the pre-race call: our most-fancied drivers and anyone who reached the podium without our backing */
function BeforeStart({ data, who }: { data: NonNullable<Data["podium"]>; who: Who }) {
  // win odds come from the podium chances, the same way the home page works them out
  const win = useMemo(() => {
    const order = data.rows.slice().sort((a, b) => (a.grid ?? 99) - (b.grid ?? 99));
    const o = outcomes(order.map((r) => r.p));
    return new Map(order.map((r, i) => [r.d, o[i].win]));
  }, [data]);
  const top = data.rows.slice(0, 6);
  const extra = data.rows.filter((r) => r.finish != null && r.finish <= 3 && !top.includes(r));
  const rows = [...top, ...extra];
  const winner = data.rows.find((r) => r.finish === 1);
  const better = data.brier < data.baseBrier;
  return (
    <section className="panel db-sec" aria-labelledby="db-before">
      <header className="db-h">
        <h2 id="db-before">Before the start</h2>
        <span className="db-score" aria-label={`${data.hits} of our top 3 on the podium`}>{data.hits}<small>/3</small></span>
      </header>
      <p className="db-lede">
        {data.source === "frozen" ? "Our call, locked between qualifying and lights out." : "What the model said from the grid, trained only on earlier seasons."}
        {winner && <> {who.name(winner.d)} won from {winner.grid ? `P${winner.grid}` : "the pit lane"}, with a {pct(win.get(winner.d) ?? 0)} chance of winning and {pct(winner.p)} of a podium.</>}
      </p>
      <table className="db-table">
        <thead><tr><th>Driver</th><th>Grid</th><th>Podium</th><th>Win</th><th>Finished</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.d} className={[r.finish != null && r.finish <= 3 ? "on" : "", i === top.length ? "gap" : ""].join(" ").trim() || undefined}>
              <td><span className="db-who"><Dot c={who.color(r.d)} />{who.name(r.d)}</span></td>
              <td>{r.grid ? `P${r.grid}` : "PL"}</td>
              <td className="db-m">{pct(r.p)}</td>
              <td className="db-m">{pct(win.get(r.d) ?? 0)}</td>
              <td>{r.finish == null ? (r.status && r.status !== "Finished" ? "Out" : "DNF") : `P${r.finish}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="db-fine">{better ? "Across the whole field, our odds beat going by grid order." : "Across the whole field, grid order alone did better this time."} Win chances are worked out from the podium chances.</p>
    </section>
  );
}

/** the eventual winner's win chance lap by lap, over a ribbon of who the model made favourite */
function DuringRace({ data, winner, who, laps }: { data: NonNullable<Data["live"]>; winner: string; who: Who; laps: number }) {
  const W = 640, H = 210, L = 36, R = 12, T = 12, B = 46;
  const end = Math.max(laps, ...data.laps.map((l) => l[0]));
  const x = (lap: number) => L + (lap / end) * (W - L - R);
  const y = (v: number) => T + (1 - v) * (H - T - B);
  const pts = data.laps.map(([lap, , , w]) => `${x(lap).toFixed(1)},${y(w).toFixed(1)}`).join(" ");
  const area = data.laps.length ? `${x(data.laps[0][0])},${y(0)} ${pts} ${x(data.laps[data.laps.length - 1][0])},${y(0)}` : "";
  // runs of the same favourite, drawn as one ribbon segment each
  const runs: { d: string; from: number; to: number }[] = [];
  for (const [lap, fav] of data.laps) {
    const last = runs[runs.length - 1];
    if (last && last.d === fav && lap === last.to + 1) last.to = lap;
    else runs.push({ d: fav, from: lap, to: lap });
  }
  const step = (W - L - R) / end;
  const since = data.winnerSince;
  return (
    <section className="panel db-sec" aria-labelledby="db-during">
      <header className="db-h"><h2 id="db-during">During the race</h2></header>
      <p className="db-lede">
        {since == null ? `The model never settled on ${who.name(winner)} as favourite.` : since <= 1 ? `${who.name(winner)} was the model's favourite from the first lap to the flag.` : `${who.name(winner)} became the model's favourite on lap ${since} and stayed there.`}
        {data.podiumSince != null && <> Its top three matched the real podium from lap {data.podiumSince}.</>}
      </p>
      <figure className="db-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${who.name(winner)}'s chance of winning by lap: ${data.laps.filter((_, i) => i % 10 === 0).map((l) => `lap ${l[0]} ${pct(l[3])}`).join(", ")}`}>
          {[0, 0.5, 1].map((t) => (
            <g key={t} className="ax"><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{pct(t)}</text></g>
          ))}
          <polygon className="area" points={area} style={{ fill: who.color(winner) }} />
          <polyline className="line" points={pts} style={{ stroke: who.color(winner) }} />
          {since != null && since > 1 && <g className="mark"><line x1={x(since)} x2={x(since)} y1={T} y2={H - B} /><text x={x(since) + 5} y={T + 10}>Lap {since}</text></g>}
          <g className="ribbon">
            {runs.map((r) => (
              <rect key={r.from} x={x(r.from) - step / 2} y={H - B + 10} width={(r.to - r.from + 1) * step} height={8} style={{ fill: who.color(r.d) }} opacity={r.d === winner ? 1 : 0.55}>
                <title>{`Laps ${r.from}–${r.to}: ${who.name(r.d)} favourite`}</title>
              </rect>
            ))}
          </g>
          <text className="ax" x={L} y={H - 6}>Lap 1</text>
          <text className="ax" x={W - R} y={H - 6} textAnchor="end">Lap {end}</text>
        </svg>
        <figcaption>{who.name(winner)}'s chance of winning, lap by lap. The strip underneath shows who the model made favourite.</figcaption>
      </figure>
    </section>
  );
}

function CallList({ title, calls, who, verb }: { title: string; calls: DebriefCall[]; who: Who; verb: string }) {
  if (!calls.length) return null;
  return (
    <>
      <h3 className="db-h3">{title}</h3>
      <ul className="db-calls">
        {calls.map((c) => (
          <li key={`${c.t}-${c.l}-${c.lap}`}>
            <span className="db-who"><Dot c={who.color(c.t)} />{who.short(c.t)} <span className="db-dim">{verb}</span> {who.short(c.l)}</span>
            <span className="db-dim">Lap {c.lap}</span>
            <b className="db-m">{pct(c.p)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

function Battles({ data, who }: { data: NonNullable<Data["battles"]>; who: Who }) {
  const row = (label: string, g: [number, number, number | null]) => g[1] > 0 && (
    <tr><td>{label}</td><td>{g[1]}</td><td className="db-m">{g[2] != null ? pct(g[2]) : "–"}</td><td>{pct(g[0] / g[1])}</td></tr>
  );
  return (
    <section className="panel db-sec" aria-labelledby="db-battles">
      <header className="db-h"><h2 id="db-battles">Battles</h2></header>
      <p className="db-lede">Across {data.fights} fights for position we expected about {Math.round(data.expected)} passes within five laps. {data.passes} happened.</p>
      <table className="db-table">
        <thead><tr><th>Our call</th><th>Fights</th><th>We said</th><th>Happened</th></tr></thead>
        <tbody>{row("50% or more", data.hi)}{row("Under 50%", data.lo)}</tbody>
      </table>
      <CallList title="Passes we didn't see coming" calls={data.surprises} who={who} verb="past" />
      <CallList title="Passes that never came" calls={data.held} who={who} verb="stuck behind" />
    </section>
  );
}

function Strip({ seq, stints, laps, label }: { seq: string; stints: number[]; laps: number; label: string }) {
  const tyres = seq.split("-");
  return (
    <span className="db-strip" role="img" aria-label={label}>
      {stints.map((len, i) => <i key={i} style={{ width: `${(len / laps) * 100}%`, background: COLOR[tyres[i]] ?? "var(--dim)" }} />)}
    </span>
  );
}

const seqName = (seq: string) => seq.split("-").map((c) => NAME[c] ?? c).join(", ");

function Strategy({ data, who }: { data: NonNullable<Data["strategy"]>; who: Who }) {
  const u = data.usual;
  const stintsOf = (pits: number[]) => { const b = [1, ...pits, data.laps + 1]; return b.slice(1).map((v, i) => v - b[i]); };
  return (
    <section className="panel db-sec" aria-labelledby="db-strategy">
      <header className="db-h"><h2 id="db-strategy">Strategy</h2></header>
      <p className="db-lede">
        {u ? <>The usual plan here was {seqName(u.seq).toLowerCase()}, from {u.races} earlier dry race{u.races === 1 ? "" : "s"}. {data.onPlan} of the top {data.top.length} ran it.</> : "No earlier races here to say what the usual plan was."}
      </p>
      <ol className="db-plans">
        {u && (
          <li className="usual">
            <span className="db-pn">Usual</span>
            <Strip seq={u.seq} stints={u.stints} laps={u.stints.reduce((a, b) => a + b, 0)} label={`Usual plan: ${seqName(u.seq)}`} />
          </li>
        )}
        {data.top.map((t) => (
          <li key={t.d} className={u && t.seq === u.seq ? "same" : undefined}>
            <span className="db-pn"><b className="db-m">P{t.finish}</b> {who.short(t.d)}</span>
            <Strip seq={t.seq} stints={stintsOf(t.pits)} laps={data.laps} label={`${who.name(t.d)}: ${seqName(t.seq)}${t.pits.length ? `, stopped on lap ${t.pits.join(" and ")}` : ", no stops"}`} />
          </li>
        ))}
      </ol>
      <p className="db-legend" aria-hidden="true">{["S", "M", "H", "I", "W"].filter((c) => data.top.some((t) => t.seq.includes(c)) || u?.seq.includes(c)).map((c) => <span key={c}><i style={{ background: COLOR[c] }} />{NAME[c]}</span>)}</p>
    </section>
  );
}

const right = (c: TeammateCall) => (c.p === 0.5 ? null : (c.p > 0.5 ? c.a : c.b) === c.quicker);

function Teammates({ data, who }: { data: NonNullable<Data["ratings"]>; who: Who }) {
  const kinds = (["quali", "race"] as const).filter((k) => data[k]?.calls.length);
  const [kind, setKind] = useState(kinds[0]);
  const s = kind ? data[kind] : undefined;
  if (!kind || !s) return null;
  const called = s.calls.filter((c) => right(c) != null);
  const hits = called.filter((c) => right(c)).length;
  const moves = Object.entries(s.moves).map(([d, [b, a]]) => ({ d, delta: a - b })).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, 4);
  const what = kind === "quali" ? "qualifying" : "race pace";
  return (
    <section className="panel db-sec" aria-labelledby="db-mates">
      <header className="db-h">
        <h2 id="db-mates">Teammates</h2>
        {kinds.length > 1 && (
          <div className="dr-seg" role="group" aria-label="Measure">
            {kinds.map((k) => <button key={k} aria-pressed={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k === "quali" ? "Qualifying" : "Race pace"}</button>)}
          </div>
        )}
      </header>
      <p className="db-lede">Going in, the driver ratings picked the quicker teammate in {hits} of {called.length} {what} battles.</p>
      <ul className="db-mates">
        {s.calls.map((c) => {
          const fav = c.p >= 0.5 ? c.a : c.b;
          const other = fav === c.a ? c.b : c.a;
          const gap = Math.abs(c.gap);
          return (
            <li key={c.a} className={right(c) === false ? "miss" : undefined}>
              <span className="db-who"><Dot c={who.color(c.a)} />{who.short(fav)} <span className="db-dim">over</span> {who.short(other)}</span>
              <b className="db-m">{pct(Math.max(c.p, 1 - c.p))}</b>
              <span className="db-res">{who.short(c.quicker)} quicker by {gap.toFixed(2)}s</span>
            </li>
          );
        })}
      </ul>
      {moves.length > 0 && (
        <>
          <h3 className="db-h3">Ratings that moved most</h3>
          <ul className="db-moves">{moves.map((m) => <li key={m.d}><span className="db-who"><Dot c={who.color(m.d)} />{who.short(m.d)}</span><b className={`db-m ${m.delta >= 0 ? "up" : "dn"}`}>{secs(m.delta)}</b></li>)}</ul>
        </>
      )}
      <p className="db-fine">Percentages are the chance, before the race, that the first driver is the quicker one. Gaps are seconds on a 90-second lap. <a href="#/drivers">All driver ratings</a></p>
    </section>
  );
}

export function DebriefView({ data, meta, index, now = new Date() }: { data: Data; meta: RaceMeta | null; index: SiteIndex; now?: Date }) {
  const entry = index.races.find((r) => r.slug === data.slug);
  const recent = entry?.date != null && now.getTime() - Date.parse(entry.date) < GATE_DAYS * 864e5;
  const [shown, setShown] = useState(!recent || readWatched(data.slug));
  const who = people(meta);
  const winner = data.finish.find((f) => f.pos === 1)?.d;
  const debriefed = index.races.filter((r) => r.hasLaps);
  const at = debriefed.findIndex((r) => r.slug === data.slug);
  const prev = at > 0 ? debriefed[at - 1] : null, next = at >= 0 && at < debriefed.length - 1 ? debriefed[at + 1] : null;
  const sub = [`Round ${data.round}`, entry?.date ? formatDay(entry.date) : null].filter(Boolean).join(" · ");
  return (
    <section className="debrief">
      <a className="db-back" href="#/scorecard">Scorecard</a>
      <h1 className="ev">{data.race} <span>{sub}</span></h1>
      {!shown ? (
        <div className="panel db-gate">
          <h2>This page has the result</h2>
          <p>It sets what we predicted against what happened, so it gives the race away.</p>
          <div className="db-row">
            {entry?.hasLaps && <a className="btn" href={`#/replay/${data.slug}`}>Watch the replay first</a>}
            <button className="ghost" onClick={() => { markWatched(data.slug); setShown(true); }}>Show the debrief</button>
          </div>
        </div>
      ) : (
        <>
          <div className="db-grid">
            {meta && meta.laps > 0 && meta.grid && entry?.hasLaps && <RaceStory slug={data.slug} meta={meta} finish={data.finish} />}
            <RaceStewards slug={data.slug} who={who} />
            {data.podium && <BeforeStart data={data.podium} who={who} />}
            {data.live && winner && <DuringRace data={data.live} winner={winner} who={who} laps={meta?.laps ?? 0} />}
            {data.battles && <Battles data={data.battles} who={who} />}
            {data.strategy && <Strategy data={data.strategy} who={who} />}
            {data.ratings && <Teammates data={data.ratings} who={who} />}
          </div>
          <nav className="db-nav" aria-label="Other races">
            {prev ? <a href={`#/scorecard/${prev.slug}`}><small>Previous</small>{prev.race}</a> : <span />}
            {entry?.hasLaps && <a className="db-replay" href={`#/replay/${data.slug}`}>Replay this race</a>}
            {next ? <a className="next" href={`#/scorecard/${next.slug}`}><small>Next</small>{next.race}</a> : <span />}
          </nav>
        </>
      )}
    </section>
  );
}

export function Debrief({ slug, index, now }: { slug: string; index: SiteIndex; now?: Date }) {
  const [data, setData] = useState<Data | null>(null);
  const [meta, setMeta] = useState<RaceMeta | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    // no debrief exported for this race yet: the lap chart and result still tell the story
    const entry = index.races.find((r) => r.slug === slug);
    const bare = () => loadResult(slug).then((r) => { if (!entry) throw new Error("unknown race"); setData({ slug, year: entry.year, round: entry.round, race: entry.race, finish: r.finish.map((f) => ({ d: f.code, pos: f.pos, status: f.status })) }); });
    loadDebrief(slug).catch(() => null).then((d) => (d ? setData(d) : bare())).catch(() => setErr(true));
    loadMeta(slug).then(setMeta, () => setMeta(null));
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const race = index.races.find((r) => r.slug === slug);
  if (err)
    return (
      <section className="debrief">
        <a className="db-back" href="#/scorecard">Scorecard</a>
        <h1 className="ev">{race?.race ?? "Race debrief"}</h1>
        <p className="sub">{race ? "This race's debrief appears after the next data export." : "We don't have that race."}</p>
      </section>
    );
  if (!data) return <Skeleton />;
  return <DebriefView data={data} meta={meta} index={index} now={now} />;
}
