import { useEffect, useMemo, useState } from "react";
import { loadRatings, type Rating, type RatingRow, type Ratings, type SiteIndex } from "../data";
import { Skeleton } from "../components/Skeleton";
import "./drivers.css";
import { Rivals } from "./Rivals";
import { Craft } from "./Craft";
import { TrackDoors } from "../components/Doors";
import { MinePicker } from "../components/MinePicker";
import { displayName } from "../model/podium";
import { mineKind, useMine } from "../mine";

type Kind = "overall" | "quali" | "race";
const KINDS: { k: Kind; label: string }[] = [{ k: "overall", label: "Overall" }, { k: "quali", label: "Qualifying" }, { k: "race", label: "Race pace" }];
const Z = 1.2816; // 80% range

/** seconds a lap, signed: +0.31s quicker, −0.12s slower */
export const secs = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}s`;
export const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 0 : n % 10]}`;

function lookup(index: SiteIndex, year: string) {
  const teams = index.teams[year] ?? {};
  const color: Record<string, string> = {}, team: Record<string, string> = {};
  for (const [name, t] of Object.entries(teams)) for (const d of t.drivers) { color[d] = t.color; team[d] = name; }
  return { color: (d: string, of?: string) => teams[of ?? ""]?.color ?? color[d] ?? "#8e8e93", team: (d: string, fallback: string | null) => team[d] ?? fallback ?? "" };
}

const pick = (r: RatingRow, k: Kind): Rating | undefined => (k === "overall" ? r.overall : r[k]);

/** dot at the rating, a line across its 80% range, centred on an average driver */
function Range({ r, max, color }: { r: Rating; max: number; color?: string }) {
  const x = (v: number) => 50 + (Math.max(-max, Math.min(max, v)) / max) * 50;
  const lo = x(r.m - Z * r.sd), hi = x(r.m + Z * r.sd);
  return (
    <span className="dr-range" aria-hidden="true">
      <i className="dr-mid" />
      <i className="dr-band" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
      <i className="dr-dot" style={{ left: `${x(r.m)}%`, background: color }} />
    </span>
  );
}

function Career({ code, data, kind, year }: { code: string; data: Ratings; kind: Kind; year: string }) {
  const pts = data.years.map((y) => {
    const row = data.seasons[String(y)]?.find((r) => r.code === code);
    const r = row && pick(row, kind);
    return r ? { y, r } : null;
  }).filter(Boolean) as { y: number; r: Rating }[];
  if (pts.length < 2) return null;
  const W = 320, H = 120, P = 34, top = 10, bot = 22;
  const hiV = Math.max(0.1, ...pts.map((p) => p.r.m + Z * p.r.sd)), loV = Math.min(-0.1, ...pts.map((p) => p.r.m - Z * p.r.sd));
  const tick = Math.abs(hiV) >= Math.abs(loV) ? Math.floor(hiV * 10) / 10 : Math.ceil(loV * 10) / 10;
  const span = Math.max(data.years.length - 1, 1);
  const x = (y: number) => P + ((y - data.years[0]) / span) * (W - P - 10);
  const yv = (v: number) => top + ((hiV - v) / (hiV - loV)) * (H - top - bot);
  return (
    <figure className="dr-career">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${code} season by season: ${pts.map((p) => `${p.y} ${secs(p.r.m)}`).join(", ")}`}>
        <line className="zero" x1={P} x2={W - 6} y1={yv(0)} y2={yv(0)} />
        <text className="ax" x={P - 6} y={yv(0) + 4} textAnchor="end">0</text>
        {tick !== 0 && <><line className="grid" x1={P} x2={W - 6} y1={yv(tick)} y2={yv(tick)} /><text className="ax" x={P - 6} y={yv(tick) + 4} textAnchor="end">{secs(tick).replace(/0s$/, "s")}</text></>}
        <polyline className="trend" points={pts.map((p) => `${x(p.y)},${yv(p.r.m)}`).join(" ")} />
        {pts.map((p) => (
          <g key={p.y} className={String(p.y) === year ? "pt on" : "pt"} tabIndex={0}>
            <line x1={x(p.y)} x2={x(p.y)} y1={yv(p.r.m + Z * p.r.sd)} y2={yv(p.r.m - Z * p.r.sd)} />
            <circle cx={x(p.y)} cy={yv(p.r.m)} r={String(p.y) === year ? 5 : 4} />
            <rect x={x(p.y) - 14} y={top} width={28} height={H - top - bot} fill="transparent" />
            <title>{`${p.y}: ${secs(p.r.m)} a lap (80% range ${secs(p.r.m - Z * p.r.sd)} to ${secs(p.r.m + Z * p.r.sd)})`}</title>
          </g>
        ))}
        {pts.map((p) => <text key={`t${p.y}`} className="ax" x={x(p.y)} y={H - 6} textAnchor="middle">{`'${String(p.y).slice(2)}`}</text>)}
      </svg>
    </figure>
  );
}

function Row({ r, rank, kind, max, look, data, year }: { r: RatingRow; rank: number; kind: Kind; max: number; look: ReturnType<typeof lookup>; data: Ratings; year: string }) {
  const [open, setOpen] = useState(false);
  const v = pick(r, kind)!;
  // a stand-in drive puts a driver under two teams in the index; the rating knows which one was theirs
  const team = r.team ?? look.team(r.code, null);
  const color = look.color(r.code, team);
  const mine = mineKind(useMine(), r.code, team);
  const mate = (kind === "race" ? r.race : r.quali)?.mate ?? r.quali?.mate ?? r.race?.mate;
  const mateKind = kind === "race" && r.race?.mate ? "race pace" : "qualifying";
  const id = `dr-${r.code}`;
  const lo = v.m - Z * v.sd, hi = v.m + Z * v.sd;
  return (
    <li className={`dr${open ? " open" : ""}${mine === "driver" ? " is-mine" : mine === "team" ? " is-mate" : ""}`} style={{ ["--tc" as string]: color }}>
      <button className="dr-row" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="dr-rank">{rank}</span>
        <span className="dr-who">
          <span className="dr-name"><i style={{ background: color }} />{displayName(r.code, r.name)}</span>
          <span className="dr-meta">{[team, r.carRank && r.cars ? `${ordinal(r.carRank)} of ${r.cars} cars` : null].filter(Boolean).join(" · ")}</span>
        </span>
        <Range r={v} max={max} />
        <span className="dr-val" aria-label={`${secs(v.m)} a lap against an average driver, 80% range ${secs(lo)} to ${secs(hi)}`}>{secs(v.m)}</span>
      </button>
      {open && (
        <div className="dr-more" id={id}>
          <dl className="dr-facts">
            {r.quali && <div><dt>Qualifying</dt><dd>{secs(r.quali.m)}</dd></div>}
            {r.race && <div><dt>Race pace</dt><dd>{secs(r.race.m)}</dd></div>}
            <div><dt>80% range</dt><dd>{secs(lo)} to {secs(hi)}</dd></div>
            {mate && <div><dt>vs {mate.code}, {mateKind}</dt><dd>{mate.won}–{mate.lost}</dd></div>}
          </dl>
          <Career code={r.code} data={data} kind={kind} year={year} />
          <p className="dr-note">{[r.quali && `${r.quali.n} qualifying sessions`, r.race && `${r.race.n} races`].filter(Boolean).join(" and ")} against a teammate in {year}.</p>
        </div>
      )}
    </li>
  );
}

export function DriversView({ data, index }: { data: Ratings; index: SiteIndex }) {
  const years = data.years.map(String);
  const [year, setYear] = useState(years[years.length - 1]);
  const [kind, setKind] = useState<Kind>("overall");
  const look = useMemo(() => lookup(index, year), [index, year]);
  const rows = useMemo(() => (data.seasons[year] ?? []).filter((r) => pick(r, kind)).slice().sort((a, b) => pick(b, kind)!.m - pick(a, kind)!.m), [data, year, kind]);
  const max = Math.max(0.3, ...rows.map((r) => Math.abs(pick(r, kind)!.m) + Z * pick(r, kind)!.sd));
  const q = data.kinds.quali?.check, rc = data.kinds.race?.check;
  return (
    <section className="drivers">
      <h1 className="ev">Drivers <span>Who is quickest once you take the car away</span></h1>
      <div className="dr-controls">
        <MinePicker index={index} name={(c) => displayName(c, data.drivers[c]?.name)} roster={(data.seasons[years[years.length - 1]] ?? []).flatMap((r) => (r.team ? [{ driver: r.code, team: r.team }] : []))} />
        <div className="dr-seg" role="group" aria-label="Measure">
          {KINDS.filter((x) => x.k === "overall" || data.kinds[x.k]).map((x) => (
            <button key={x.k} aria-pressed={kind === x.k} className={kind === x.k ? "on" : ""} onClick={() => setKind(x.k)}>{x.label}</button>
          ))}
        </div>
        <label className="dr-year">
          <select aria-label="Season" value={year} onChange={(e) => setYear(e.target.value)}>
            {years.slice().reverse().map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
      </div>
      <div className="dr-cols">
        <div className="panel">
          <div className="dr-head" aria-hidden="true">
            <span>Seconds a lap against an average driver in the same car</span>
            <span className="dr-scale"><em>slower</em><em>quicker</em></span>
          </div>
          <ol className="dr-list">{rows.map((r, i) => <Row key={`${year}-${r.code}`} r={r} rank={i + 1} kind={kind} max={max} look={look} data={data} year={year} />)}</ol>
        </div>
        <aside className="panel dr-side">
          <h2>How this works</h2>
          <p>We only ever compare drivers in the same car on the same day: qualifying laps, and clean race laps away from pit stops and safety cars. Drivers who change teams link those teammate battles across the whole grid, back to 2018.</p>
          <p>Each number is a career level plus that season's form, both pulled towards an average driver until the evidence says otherwise. The line shows where the true number sits 8 times in 10.</p>
          {(q?.rate != null || rc?.rate != null) && (
            <>
              <h3>Does it hold up?</h3>
              <p>Rated on earlier seasons only, then asked who wins each teammate battle in {q?.years[0]}–{q?.years[q.years.length - 1]}:</p>
              <dl className="dr-check">
                {q?.rate != null && <div><dt>Qualifying</dt><dd>{Math.round(q.rate * 100)}%<small>{q.right} of {q.called} called right</small></dd></div>}
                {rc?.rate != null && <div><dt>Race pace</dt><dd>{Math.round(rc.rate * 100)}%<small>{rc.right} of {rc.called} called right</small></dd></div>}
              </dl>
              <p className="dr-fine">A coin toss gets 50%. Race laps carry more noise than qualifying, from traffic and strategy.</p>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

export function Drivers({ index }: { index: SiteIndex }) {
  const [data, setData] = useState<Ratings | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { loadRatings().then(setData, () => setErr(true)); }, []);
  if (err) return <><section className="drivers"><h1 className="ev">Drivers</h1><p className="sub">Driver ratings appear after the next data export.</p></section><Craft index={index} /><TrackDoors /><Rivals index={index} /></>;
  if (!data) return <Skeleton />;
  return <><DriversView data={data} index={index} /><Craft index={index} /><TrackDoors /><Rivals index={index} /></>;
}
