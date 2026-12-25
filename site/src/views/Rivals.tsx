import { useEffect, useMemo, useState } from "react";
import { loadRivals, type Rivals as RivalsData, type SiteIndex } from "../data";
import { useHash } from "../components/Shell";
import { useMine } from "../mine";
import { readWatched } from "../weekend/state";
import "./rivals.css";

const DAY = 864e5;
const key = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);

function teamColors(index: SiteIndex) {
  const out: Record<string, string> = {};
  for (const y of Object.keys(index.teams).sort()) for (const t of Object.values(index.teams[y])) for (const d of t.drivers) out[d] = t.color;
  return out;
}

/** a pair to open on: the fan's driver and their teammate, else the pair with the most races together among this season's drivers */
function firstPair(data: RivalsData, index: SiteIndex, mine: string | undefined): [string, string] {
  const years = Object.keys(index.teams).sort();
  const now = Object.values(index.teams[years[years.length - 1]] ?? {});
  if (mine) {
    const mate = now.find((t) => t.drivers.includes(mine))?.drivers.find((d) => d !== mine && data.pairs[key(d, mine)]);
    if (mate) return [mine, mate];
  }
  const current = new Set(now.flatMap((t) => t.drivers));
  // no driver picked: open on the rivalry most people come for, while both still race
  if (current.has("HAM") && current.has("VER") && data.pairs["HAM-VER"]) return ["HAM", "VER"];
  const best = Object.entries(data.pairs).filter(([k]) => k.split("-").every((c) => current.has(c))).sort((a, b) => b[1].ahead[0] + b[1].ahead[1] - (a[1].ahead[0] + a[1].ahead[1]))[0];
  return (best?.[0].split("-") as [string, string]) ?? ["HAM", "VER"];
}

function Split({ label, a, b, ca, cb }: { label: string; a: number; b: number; ca: string; cb: string }) {
  const t = a + b || 1;
  return (
    <div className="rv-split">
      <div className="rv-nums"><b className="num">{a}</b><span>{label}</span><b className="num">{b}</b></div>
      <div className="rv-bar" aria-hidden="true"><i style={{ width: `${(100 * a) / t}%`, background: ca }} /><i style={{ width: `${(100 * b) / t}%`, background: cb }} /></div>
    </div>
  );
}

export function RivalsView({ data, index, now = new Date() }: { data: RivalsData; index: SiteIndex; now?: Date }) {
  const hash = useHash();
  const mine = useMine();
  const linked = hash.match(/^#\/drivers\/vs\/([A-Z]{3})-([A-Z]{3})$/i);
  const [pair, setPair] = useState<[string, string]>(() =>
    linked && data.pairs[key(linked[1].toUpperCase(), linked[2].toUpperCase())] ? [linked[1].toUpperCase(), linked[2].toUpperCase()] : firstPair(data, index, mine?.driver));
  useEffect(() => {
    if (linked) document.getElementById("rv")?.scrollIntoView?.({ block: "start" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const colors = useMemo(() => teamColors(index), [index]);
  const [a, b] = pair;
  const flip = a > b;
  const r = data.pairs[key(a, b)];
  const codes = Object.keys(data.names).sort((x, y) => data.names[x].localeCompare(data.names[y]));
  const rivalsOf = (c: string) => codes.filter((d) => d !== c && data.pairs[key(c, d)]);
  const pick = (i: 0 | 1, c: string) => {
    const next: [string, string] = i === 0 ? [c, pair[1]] : [pair[0], c];
    if (!data.pairs[key(...next)]) next[1 - i] = rivalsOf(c)[0];
    setPair(next);
    history.replaceState(null, "", `#/drivers/vs/${next[0]}-${next[1]}`);
  };
  const ord = <T,>(x: [T, T]): [T, T] => (flip ? [x[1], x[0]] : x);
  const ca = colors[a] ?? "#888", cb0 = colors[b] ?? "#888";
  const cb = ca === cb0 ? "#ffffff80" : cb0; // teammates share a colour
  const fresh = (slug: string) => { const d = data.races[slug]?.[2]; return !!d && now.getTime() - Date.parse(d) < 7 * DAY && !readWatched(slug); };
  const nm = (c: string) => data.names[c] ?? c;
  const last = r ? r.last.map(([slug, pa, pb, oa, ob]) => { const [x, y] = ord([pa, pb]); const [ox, oy] = ord([oa, ob]); return { slug, x, y, ox, oy }; }) : [];
  const best = r ? ord(r.best) : [null, null];
  return (
    <section className="rv band" id="rv" aria-labelledby="rv-h">
      <div className="rv-head">
        <h2 id="rv-h">Head to head</h2>
        <p>Any two drivers who raced each other since 2018: who finished ahead, and who passed whom on track.</p>
      </div>
      <div className="panel rv-card">
        <div className="rv-who">
          {[0, 1].map((i) => {
            const c = pair[i];
            return (
              <label key={i} className={`rv-pick${i ? " r" : ""}`} style={{ ["--tc" as string]: i ? cb : ca }}>
                <i aria-hidden="true" />
                <select aria-label={i ? "Second driver" : "First driver"} value={c} onChange={(e) => pick(i as 0 | 1, e.target.value)}>
                  {(i ? rivalsOf(pair[0]) : codes).map((d) => <option key={d} value={d}>{nm(d)}</option>)}
                </select>
              </label>
            );
          })}
          <button className="rv-swap" aria-label="Swap" onClick={() => { setPair([b, a]); history.replaceState(null, "", `#/drivers/vs/${b}-${a}`); }}>⇄</button>
        </div>
        {r ? (
          <>
            <Split label="Finished ahead" a={ord(r.ahead)[0]} b={ord(r.ahead)[1]} ca={ca} cb={cb} />
            <Split label="Passed the other on track" a={ord(r.passes)[0]} b={ord(r.passes)[1]} ca={ca} cb={cb} />
            <p className="rv-n">{r.races} races together. A retirement counts as finishing behind.</p>
            <h3 className="rv-h3">Latest meetings</h3>
            <ol className="rv-last">
              {last.map((m) => {
                const [yr, name] = data.races[m.slug] ?? [0, m.slug];
                const hide = fresh(m.slug);
                const aAhead = !m.ox && (m.oy || (m.x ?? 99) < (m.y ?? 99));
                return (
                  <li key={m.slug}>
                    <span className="rv-race">{name} {yr}</span>
                    {hide ? <span className="rv-hid">Hidden until you've watched it</span> : (
                      <span className="rv-res num"><b className={aAhead ? "w" : ""} style={{ ["--tc" as string]: ca }}>{m.ox ? "Out" : `P${m.x}`}</b><b className={aAhead ? "" : "w"} style={{ ["--tc" as string]: cb }}>{m.oy ? "Out" : `P${m.y}`}</b></span>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="rv-best">
              {[0, 1].map((i) => {
                const x = best[i];
                const who = pair[i];
                if (!x || fresh(x[0])) return <p key={i} />;
                const [yr, name] = data.races[x[0]] ?? [0, x[0]];
                return <p key={i}><span>{nm(who).split(" ").slice(-1)[0]}'s best day</span><b>{name} {yr}</b><small>{x[1]} place{x[1] === 1 ? "" : "s"} ahead</small></p>;
              })}
            </div>
          </>
        ) : <p className="rv-n">These two never raced each other.</p>}
      </div>
    </section>
  );
}

export function Rivals({ index }: { index: SiteIndex }) {
  const [data, setData] = useState<RivalsData | null>(null);
  useEffect(() => { loadRivals().then(setData, () => setData(null)); }, []);
  return data ? <RivalsView data={data} index={index} /> : null;
}
