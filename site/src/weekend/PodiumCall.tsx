import { useState } from "react";
import type { Pred } from "../model/podium";
import { callLink, callsFor, cleanName, myName, saveMine, setMyName, type Call } from "./picks";
import "./podiumcall.css";

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Your podium call for this race, next to ours, saved on this device and sent to friends as a link. */
export function PodiumCall({ race, raceName, preds, colors, name, lockAt, now }: {
  race: string; raceName: string; preds: Pred[]; colors: Record<string, { color: string }>; name: (code: string) => string;
  /** lights out: calls can't change after it */
  lockAt: string | null; now: Date;
}) {
  const saved = callsFor(race);
  const [pick, setPick] = useState<string[]>(saved.mine ?? []);
  const [who, setWho] = useState(myName());
  const [copied, setCopied] = useState<string | null>(null);
  const locked = !!lockAt && Date.parse(lockAt) <= now.getTime();
  const byP = [...preds].sort((a, b) => b.p - a.p);
  const ours = byP.slice(0, 3).map((p) => p.driver);
  const full = pick.length === 3;
  const friends = Object.entries(saved.friends ?? {});

  const update = (next: string[]) => {
    setPick(next);
    setCopied(null);
    saveMine(race, next.length === 3 ? (next as Call) : null);
  };
  const tap = (d: string) => {
    if (locked) return;
    if (pick.includes(d)) update(pick.filter((x) => x !== d));
    else if (!full) update([...pick, d]);
  };
  const share = async () => {
    const n = cleanName(who);
    if (n) setMyName(n);
    const url = callLink(race, n || "A friend", pick as Call);
    const text = `My ${raceName.replace(/ Grand Prix$/, " GP")} podium: ${pick.join(", ")}. Open this to add it to your league on Undercut:`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); setCopied("Link copied. Paste it in the group chat."); }
    } catch { setCopied(url); }
  };

  return (
    <div className="pc">
      <div className="pc-slots" aria-label="Your podium call">
        {[0, 1, 2].map((i) => {
          const d = pick[i];
          return (
            <button key={i} className={`pc-slot p${i + 1}${d ? " set" : ""}`} style={{ ["--tc" as string]: d ? colors[d]?.color ?? "#888" : "transparent" }}
              disabled={locked || !d} onClick={() => d && tap(d)} aria-label={d ? `P${i + 1}: ${name(d)}. Tap to take off` : `P${i + 1}: empty`}>
              <span className="pc-pos">P{i + 1}</span>
              {d ? <><b>{d}</b><small>{name(d)}</small></> : <small>{i === pick.length && !locked ? "Tap a driver" : ""}</small>}
            </button>
          );
        })}
      </div>
      <p className="pc-ours">Our call: {ours.map((d, i) => <span key={d}><i style={{ background: colors[d]?.color ?? "#888" }} />{d}{i < 2 ? "" : ""}</span>)}{full && pick.join() === ours.join() && <em> · Same as ours</em>}</p>
      {!locked && (
        <div className="pc-field" role="group" aria-label="Drivers, likeliest on the podium first">
          {byP.map((p) => (
            <button key={p.driver} aria-pressed={pick.includes(p.driver)} disabled={full && !pick.includes(p.driver)} onClick={() => tap(p.driver)} style={{ ["--tc" as string]: colors[p.driver]?.color ?? "#888" }}>
              <i aria-hidden="true" />{p.driver}<span className="num">{pct(p.p)}</span>
            </button>
          ))}
        </div>
      )}
      {full && !locked && (
        <div className="pc-share">
          <input aria-label="Your name, shown to friends" placeholder="Your name" value={who} maxLength={20} onChange={(e) => setWho(e.target.value)} />
          <button className="btn" onClick={share}>Send to friends</button>
          {copied && <span className="pc-copied" role="status">{copied}</span>}
        </div>
      )}
      <p className="pc-note">
        {locked ? (pick.length === 3 ? "Locked at lights out. Graded on the Scorecard after the race." : "Calls closed at lights out.")
          : full ? "Saved on this device. You can change it until lights out. 3 points for each driver in the right place, 1 for the podium in another place."
          : "Pick three in order. 3 points for each driver in the right place, 1 for the podium in another place."}
        {friends.length > 0 && ` ${friends.length === 1 ? `${friends[0][0]}'s call is` : `${friends.length} friends' calls are`} in too.`}
      </p>
    </div>
  );
}
