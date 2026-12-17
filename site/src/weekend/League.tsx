import { useEffect, useState } from "react";
import type { ScoredRace } from "../data";
import { allCalls, parseCallHash, removeFriend, saveFriend, scoreCall, type Call } from "./picks";
import "./podiumcall.css";

type Player = { name: string; you?: boolean; model?: boolean; points: number; races: number; perfect: number };

/** Our call in the order we'd put it: the three likeliest, likeliest first. */
const modelCall = (r: ScoredRace): Call => [...r.picks].sort((a, b) => b.p - a.p).slice(0, 3).map((p) => p.driver) as Call;
const podiumOf = (r: ScoredRace) => [...r.podium].sort((a, b) => (a.finish ?? 9) - (b.finish ?? 9)).map((p) => p.driver);

export function useFriendLink(): string | null {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const f = parseCallHash(location.hash);
    if (!f) return;
    saveFriend(f.race, f.name, f.call);
    setNote(`Added ${f.name}'s call (${f.call.join(", ")}) for round ${f.race.split("-")[1]}, ${f.race.split("-")[0]}.`);
    history.replaceState(null, "", "#/scorecard");
  }, []);
  return note;
}

/** The fan, their friends and our model, scored race by race on the podium calls each made. */
export function League({ races, hidden, color }: { races: ScoredRace[]; hidden: (r: ScoredRace) => boolean; color: (year: number) => (d: string) => string }) {
  const note = useFriendLink();
  const [, bump] = useState(0);
  const calls = allCalls();
  const bySlug = new Map(races.map((r) => [r.slug, r]));
  const played = Object.entries(calls).filter(([, c]) => c.mine || Object.keys(c.friends ?? {}).length);
  if (!played.length && !note) return null;

  const players = new Map<string, Player>();
  const add = (name: string, pts: { points: number; exact: number } | null, flags: Partial<Player> = {}) => {
    const p = players.get(name) ?? { name, points: 0, races: 0, perfect: 0, ...flags };
    if (pts) { p.points += pts.points; p.races += 1; p.perfect += pts.exact === 3 ? 1 : 0; }
    players.set(name, p);
  };
  const graded: { r: ScoredRace; rows: { name: string; call: Call; points: number; you?: boolean; model?: boolean }[] }[] = [];
  const waiting: string[] = [];
  let veiled = 0;
  for (const [slug, c] of played.sort(([a], [b]) => (a < b ? 1 : -1))) {
    const r = bySlug.get(slug);
    if (!r) { waiting.push(slug); continue; }
    if (hidden(r)) { veiled++; continue; }
    const pod = podiumOf(r);
    const rows = [] as (typeof graded)[number]["rows"];
    if (c.mine) { const s = scoreCall(c.mine, pod); add("You", s, { you: true }); rows.push({ name: "You", call: c.mine, points: s.points, you: true }); }
    for (const [n, call] of Object.entries(c.friends ?? {})) { const s = scoreCall(call, pod); add(n, s); rows.push({ name: n, call, points: s.points }); }
    const m = scoreCall(modelCall(r), pod);
    add("Undercut", m, { model: true });
    rows.push({ name: "Undercut", call: modelCall(r), points: m.points, model: true });
    graded.push({ r, rows: rows.sort((a, b) => b.points - a.points) });
  }
  const table = [...players.values()].filter((p) => p.races).sort((a, b) => b.points - a.points || a.races - b.races);

  return (
    <section className="panel lg" aria-labelledby="lg-h">
      <div className="lg-head">
        <h2 id="lg-h">Your league</h2>
        <p>Podium calls made on this device and the ones friends sent you, against ours. 3 points for the right driver in the right place, 1 for the podium in another place.</p>
      </div>
      {note && <p className="lg-note" role="status">{note}</p>}
      {table.length > 0 ? (
        <ol className="lg-table">
          {table.map((p, i) => (
            <li key={p.name} className={p.you ? "you" : p.model ? "model" : ""}>
              <span className="lg-rank num">{i + 1}</span>
              <span className="lg-name">{p.name}{p.model && <small> our model</small>}</span>
              <span className="lg-sub">{p.races} race{p.races === 1 ? "" : "s"}{p.perfect ? ` · ${p.perfect} perfect` : ""}</span>
              <b className="num">{p.points}</b>
              {!p.you && !p.model && <button className="lg-x" aria-label={`Remove ${p.name}`} onClick={() => { removeFriend(p.name); bump((n) => n + 1); }}>×</button>}
            </li>
          ))}
        </ol>
      ) : <p className="lg-empty">Nothing graded yet. Calls are scored here once the race is run.</p>}
      {graded.slice(0, 6).map(({ r, rows }) => {
        const c = color(r.year);
        const pod = podiumOf(r);
        return (
          <div className="lg-race" key={r.slug}>
            <div className="lg-rh"><b>{r.race.replace(/ Grand Prix$/, "")} {r.year}</b><span>Podium {pod.map((d, i) => <em key={d}><i style={{ background: c(d) }} />{d}{i < 2 ? "" : ""}</em>)}</span></div>
            <ul>
              {rows.map((x) => (
                <li key={x.name} className={x.you ? "you" : ""}>
                  <span className="lg-who">{x.name}</span>
                  <span className="lg-call">{x.call.map((d, i) => <span key={d} className={pod[i] === d ? "exact" : pod.includes(d) ? "on" : "off"}><i style={{ background: c(d) }} />{d}</span>)}</span>
                  <b className="num">{x.points}</b>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {(waiting.length > 0 || veiled > 0) && <p className="lg-empty">{[waiting.length ? `${waiting.length} call${waiting.length === 1 ? "" : "s"} waiting for the race` : "", veiled ? `${veiled} recent race${veiled === 1 ? "" : "s"} hidden until you've watched ${veiled === 1 ? "it" : "them"}` : ""].filter(Boolean).join(" · ")}.</p>}
    </section>
  );
}
