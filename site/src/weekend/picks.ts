/**
 * Podium calls by the fan and their friends, kept on this device. A call is three driver codes, P1 to P3,
 * made before lights out. A friend's call arrives as a link (#/scorecard/call/<race>/<name>/<A-B-C>), so a
 * group chat can play a season-long league with no accounts.
 */
export type Call = [string, string, string];
export type RaceCalls = { mine?: Call; at?: string; friends: Record<string, Call> };
type Store = Record<string, RaceCalls>;

const KEY = "undercut.calls";
const NAME_KEY = "undercut.name";

function read(): Store {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function write(s: Store) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export const allCalls = (): Store => read();
export const callsFor = (race: string): RaceCalls => read()[race] ?? { friends: {} };

export function saveMine(race: string, call: Call | null, at = new Date()): void {
  const s = read();
  const r = s[race] ?? { friends: {} };
  if (call) { r.mine = call; r.at = at.toISOString(); } else { delete r.mine; delete r.at; }
  s[race] = r;
  write(s);
}

export function saveFriend(race: string, name: string, call: Call): void {
  const s = read();
  const r = s[race] ?? { friends: {} };
  r.friends = { ...r.friends, [name]: call };
  s[race] = r;
  write(s);
}

export function removeFriend(name: string): void {
  const s = read();
  for (const r of Object.values(s)) delete r.friends?.[name];
  write(s);
}

export const myName = (): string => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };
export const setMyName = (n: string) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private mode */ } };

const CODE = /^[A-Z]{3}$/;
/** a friend's name kept short and plain, so a link can't carry anything odd */
export const cleanName = (n: string) => n.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 20);

export function callLink(race: string, name: string, call: Call): string {
  const base = typeof location !== "undefined" ? `${location.origin}${location.pathname}` : "";
  return `${base}#/scorecard/call/${race}/${encodeURIComponent(cleanName(name) || "A friend")}/${call.join("-")}`;
}

/** reads #/scorecard/call/<race>/<name>/<A-B-C>; null when it isn't a well-formed call */
export function parseCallHash(hash: string): { race: string; name: string; call: Call } | null {
  const m = hash.match(/^#\/scorecard\/call\/(\d{4}-\d{1,2})\/([^/]+)\/([A-Za-z]{3}-[A-Za-z]{3}-[A-Za-z]{3})$/);
  if (!m) return null;
  let name: string;
  try { name = cleanName(decodeURIComponent(m[2])); } catch { return null; }
  const call = m[3].toUpperCase().split("-") as Call;
  if (!name || !call.every((c) => CODE.test(c)) || new Set(call).size !== 3) return null;
  return { race: m[1], name, call };
}

/** 3 points for a driver in the right place, 1 for one on the podium in another place: 9 is a perfect call */
export function scoreCall(call: Call, podium: string[]): { points: number; exact: number; on: number } {
  let exact = 0, on = 0;
  call.forEach((d, i) => { if (podium[i] === d) exact++; else if (podium.includes(d)) on++; });
  return { points: 3 * exact + on, exact, on };
}
