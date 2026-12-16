import { useSyncExternalStore } from "react";
import type { SiteIndex } from "./data";

/** The fan's own driver and their team, kept on this device only. */
export type Mine = { driver: string; team: string } | null;

const KEY = "undercut.mine";
const EVENT = "undercut:mine";

export function readMine(): Mine {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v.driver === "string" && typeof v.team === "string" ? v : null;
  } catch {
    return null;
  }
}

let cached: Mine = typeof localStorage === "undefined" ? null : readMine();
let cachedKey = JSON.stringify(cached);

export function setMine(m: Mine): void {
  try {
    if (m) localStorage.setItem(KEY, JSON.stringify(m));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: it lasts this visit only */
  }
  cached = m;
  cachedKey = JSON.stringify(m);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    const m = readMine();
    if (JSON.stringify(m) !== cachedKey) { cached = m; cachedKey = JSON.stringify(m); }
    cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", onStorage); };
}

/** The fan's driver, live: every page that shows it updates when it's changed anywhere. */
export function useMine(): Mine {
  return useSyncExternalStore(subscribe, () => cached, () => null);
}

/** Is this car the fan's? Their driver always; a teammate of theirs counts as "team" in a year their driver isn't there. */
export function mineKind(m: Mine, code: string, team?: string | null): "driver" | "team" | null {
  if (!m) return null;
  if (code === m.driver) return "driver";
  if (team && team === m.team) return "team";
  return null;
}

/**
 * Line-ups team by team, for the picker: the roster the page knows (next season's, say) when given, otherwise
 * everyone who drove for each team in the latest season.
 */
export function lineups(index: SiteIndex, roster?: { driver: string; team: string }[]): { team: string; color: string; drivers: string[] }[] {
  const years = Object.keys(index.teams).sort();
  const t = index.teams[years[years.length - 1]] ?? {};
  if (!roster?.length) return Object.entries(t).map(([team, v]) => ({ team, color: v.color, drivers: v.drivers }));
  const by = new Map<string, string[]>();
  for (const r of roster) if (!by.get(r.team)?.includes(r.driver)) by.set(r.team, [...(by.get(r.team) ?? []), r.driver]);
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([team, drivers]) => ({ team, color: t[team]?.color ?? "#888", drivers }));
}

/** For tests: forget the cached value so the next read comes from storage. */
export function _resetMine(): void {
  cached = readMine();
  cachedKey = JSON.stringify(cached);
}
