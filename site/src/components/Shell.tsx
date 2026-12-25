import { useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Backdrop } from "./Hero";
import { Logo } from "./Logo";
import { TabIcon } from "./TabIcon";
import "./shell.css";

export const ROUTES = [
  { path: "weekend", label: "Home", short: "Home" },
  { path: "race", label: "Race", short: "Race" },
  { path: "season", label: "Season ahead", short: "Ahead" },
  { path: "testing", label: "Testing", short: "Testing" },
  { path: "drivers", label: "Drivers", short: "Drivers" },
  { path: "replay", label: "Replay", short: "Replay" },
  { path: "circuits", label: "Circuits", short: "Circuits" },
  { path: "scorecard", label: "Scorecard", short: "Scores" },
  // reached from the pages they belong to, not the nav
  { path: "lab", label: "Grid Lab", short: "Grid Lab" },
  { path: "about", label: "How we know", short: "About" },
  { path: "preview", label: "Race week", short: "Week" },
] as const;

/** pages off the menu light up the tab they belong to */
const PARENT: Partial<Record<Route, Route>> = { about: "scorecard", preview: "weekend" };

export type Route = (typeof ROUTES)[number]["path"];

export function currentRoute(): Route {
  const p = window.location.hash.replace(/^#\/?/, "").split("/")[0];
  return (ROUTES.find((r) => r.path === p)?.path ?? "weekend") as Route;
}

const listeners = new Set<(h: string) => void>();
function onHash() {
  const next = window.location.hash;
  const apply = () => listeners.forEach((f) => f(next));
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (doc.startViewTransition && !calm) doc.startViewTransition(() => flushSync(apply));
  else apply();
}

export function useHash(): string {
  const [h, setH] = useState(window.location.hash);
  useEffect(() => {
    if (!listeners.size) window.addEventListener("hashchange", onHash);
    listeners.add(setH);
    return () => {
      listeners.delete(setH);
      if (!listeners.size) window.removeEventListener("hashchange", onHash);
    };
  }, []);
  return h;
}

/** 0 at the top, 1 once a screen has scrolled by: drives the scrim over the fixed hero photo */
function useScrollDim() {
  useEffect(() => {
    let raf = 0;
    const set = () => { raf = 0; document.documentElement.style.setProperty("--scrolled", String(Math.min(window.scrollY / Math.max(window.innerHeight, 1), 1).toFixed(3))); };
    const on = () => { if (!raf) raf = requestAnimationFrame(set); };
    set();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, []);
}

export function useRoute(): Route {
  useHash();
  return currentRoute();
}

export function formatDay(iso: string) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function Shell({ asOf, live = false, ahead, backdrop, satellite = false, testing = false, children }: { asOf?: string; live?: boolean; ahead?: number | null; backdrop?: string; satellite?: boolean; testing?: boolean; children: ReactNode }) {
  const route = useRoute();
  // the Race tab shows only where the laptop's live server answers (home Wi-Fi); #/race still opens by direct link for alert setup
  // Testing is a tab around pre-season testing only; the rest of the year it's a link from the season page
  const routes = ROUTES.filter((r) => (r.path !== "race" || live) && !["preview", "about", "lab"].includes(r.path) && (r.path !== "testing" || testing || route === "testing"));
  const lab = route === "lab" ? (/^#\/lab\/grid/.test(window.location.hash) ? "season" : "circuits") : null;
  const tab = lab ?? PARENT[route] ?? route;
  const link = (r: (typeof ROUTES)[number], label: string, icon = false) => {
    const text = r.path === "season" && ahead ? String(ahead) : label;
    return (
    <a key={r.path} href={`#/${r.path}`} aria-current={route === r.path ? "page" : tab === r.path ? "true" : undefined} className={tab === r.path ? "on" : ""}>{icon && <TabIcon route={r.path} />}{icon ? <span>{text}</span> : text}</a>
    );
  };
  useScrollDim();
  const flush = route === "weekend" || route === "season" || route === "preview" || /^#\/lab\/grid/.test(window.location.hash) || /^#\/circuits\/[^/]+/.test(window.location.hash) || /^#\/replay\/[^/]+/.test(window.location.hash);
  return (
    <div className="frame">
      {backdrop && (!flush || satellite) && <Backdrop circuit={backdrop} satellite={satellite} />}
      <header className="bar">
        <a className="brand" href="#/weekend" aria-label="Undercut, home"><Logo className="mark" /><span>undercut</span></a>
        <nav className="top" aria-label="Main">{routes.map((r) => link(r, r.label))}</nav>
        {asOf && <div className="asof">Data as of <b>{formatDay(asOf)}</b></div>}
      </header>
      <main className={flush ? "page flush" : "page"}>{children}</main>
      <nav className="bottom" aria-label="Main">{routes.map((r) => link(r, r.short, true))}</nav>
    </div>
  );
}
