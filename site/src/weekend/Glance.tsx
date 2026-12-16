import type { CalendarEntry } from "../data";

/** "in 2 days", "in 5 h 20 min", "now" */
export function until(ms: number): string {
  if (ms <= 0) return "now";
  const min = Math.round(ms / 60000);
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `in ${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
  const d = Math.round(h / 24);
  return `in ${d} day${d === 1 ? "" : "s"}`;
}

const LABEL = { sprint: "Sprint", quali: "Qualifying", race: "Race" } as const;

/** the next session still to start this weekend, when its time is known */
export function nextSession(c: CalendarEntry, now: Date): { name: string; at: Date; timed: boolean } | null {
  const rows = (["sprint", "quali", "race"] as const)
    .map((k) => ({ k, v: c.sessions[k] }))
    .filter((r): r is { k: "sprint" | "quali" | "race"; v: string } => !!r.v)
    .map((r) => ({ name: LABEL[r.k], at: new Date(r.v.length <= 10 ? `${r.v}T12:00:00Z` : r.v), timed: r.v.length > 10 }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  return rows.find((r) => r.at.getTime() + 2 * 3600e3 > now.getTime()) ?? null;
}

const when = (s: { at: Date; timed: boolean }) =>
  s.at.toLocaleString("en-GB", s.timed ? { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric", month: "short" });

/** one line under the hero: what's next, what the grid is, and the pole sitter once it's known */
export function Glance({ race, now, gridSet, pole, favourite }: { race: CalendarEntry; now: Date; gridSet: boolean; pole?: { code: string; name: string } | null; favourite: { code: string; p: number } }) {
  const s = nextSession(race, now);
  const live = s && s.at.getTime() <= now.getTime();
  return (
    <div className="wrapx">
      <dl className="glance" aria-label="This weekend at a glance">
        <div>
          <dt>Next</dt>
          <dd>{s ? <>{s.name} <span>{live ? "on now" : `${when(s)} · ${until(s.at.getTime() - now.getTime())}`}</span></> : "Race weekend done"}</dd>
        </div>
        <div>
          <dt>Grid</dt>
          <dd>{gridSet ? <>Set by qualifying{pole && <span> · pole {pole.name}</span>}</> : <>Projected <span>from recent qualifying</span></>}</dd>
        </div>
        <div>
          <dt>Favourite</dt>
          <dd>{favourite.code} <span>{Math.round(favourite.p * 100)}% podium</span></dd>
        </div>
      </dl>
    </div>
  );
}
