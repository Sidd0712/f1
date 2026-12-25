// Visitor counts through GoatCounter: no cookies, no personal data stored. Off unless the build names an account.
type Goat = { no_onload?: boolean; count?: (v: { path: string; title: string }) => void };

export const COUNTER = import.meta.env.VITE_GOATCOUNTER;

/** The page a hash stands for. Grid Lab links carry someone's own grid, so everything after the page name is dropped. */
export function visitPath(hash: string): string {
  const parts = hash.replace(/^#?\/?/, "").split("?")[0].split("/").filter(Boolean);
  if (!parts.length) return "/";
  return "/" + parts.slice(0, parts[0] === "lab" && parts[1] === "grid" ? 2 : 3).join("/");
}

/** Counts this page and every page opened after it. Returns a function that stops counting. */
export function countVisits(code: string | undefined = COUNTER): () => void {
  if (!code) return () => {};
  const w = window as Window & { goatcounter?: Goat };
  w.goatcounter = { ...w.goatcounter, no_onload: true };
  let last = "";
  const count = () => {
    const path = visitPath(location.hash);
    if (path === last || !w.goatcounter?.count) return;
    last = path;
    w.goatcounter.count({ path, title: document.title });
  };
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = `https://${code}.goatcounter.com/count`;
  s.addEventListener("load", count);
  document.head.append(s);
  window.addEventListener("hashchange", count);
  return () => { window.removeEventListener("hashchange", count); s.remove(); };
}
