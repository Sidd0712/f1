import { useEffect, useRef, useState } from "react";
import tracks from "../tracks.json";
import { loadWatch, type SiteIndex, type WatchRating } from "../data";
import { WatchScore } from "../components/WatchScore";
import { watchWhy } from "../replay/watch";
import { formatDay } from "../components/Shell";
import { readWatched } from "../weekend/state";
import "./replay.css";

export function TrackOutline({ circuit, className }: { circuit: string; className?: string }) {
  const d = (tracks as Record<string, string>)[circuit];
  return (
    <svg className={className} viewBox="0 0 300 170" aria-hidden="true">
      {d && <path d={d} fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" pathLength={1000} />}
    </svg>
  );
}

// Reveal cards as they enter the viewport, staggering each batch that appears together,
// so every round gets the rise, not just the ones on the first screen.
function useReveal(key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box || typeof IntersectionObserver === "undefined") return;
    const cards = [...box.children] as HTMLElement[];
    cards.forEach((c) => { c.classList.remove("in"); c.style.removeProperty("--d"); });
    box.classList.add("reveal");
    const io = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach((e, i) => {
        const el = e.target as HTMLElement;
        el.style.setProperty("--d", `${Math.min(i, 11) * 30}ms`);
        el.classList.add("in");
        io.unobserve(el);
      });
    }, { rootMargin: "0px 0px -40px 0px" });
    cards.forEach((c) => io.observe(c));
    return () => { io.disconnect(); box.classList.remove("reveal"); };
  }, [key]);
  return ref;
}

export function SeasonBrowser({ index }: { index: SiteIndex }) {
  const races = index.races.filter((r) => r.hasLaps);
  const years = [...new Set(races.map((r) => r.year))].sort((a, b) => b - a);
  const [year, setYear] = useState(years[0]);
  const [best, setBest] = useState(false);
  const [watch, setWatch] = useState<Record<string, WatchRating> | null>(null);
  useEffect(() => { loadWatch().then(setWatch, () => setWatch(null)); }, []);
  const racesRef = useReveal(`${year}${best}`);
  const top = watch ? races.filter((r) => watch[r.slug]).sort((a, b) => watch[b.slug].score - watch[a.slug].score).slice(0, 6) : [];
  const latest = [...races].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
  const seen = latest ? readWatched(latest.slug) : false;
  return (
    <section>
      <h1 className="ev">Replay <span>Any race since 2018, results hidden until you reach the flag</span></h1>
      {latest && (
        <a className="latest" href={`#/replay/${latest.slug}`}>
          <TrackOutline circuit={latest.circuit} className="outline" />
          <span className="lt">
            <span className="rnd">Latest · Round {latest.round} · {formatDay(latest.date)}</span>
            <b>{latest.race}</b>
            <span className="cir">{latest.circuit}</span>
          </span>
          <span className="go">{seen ? "Watch again" : "Start at lap 0"}</span>
        </a>
      )}
      {top.length > 0 && (
        <section className="rewatch" aria-labelledby="rewatch-h">
          <div className="rewatch-h">
            <h2 id="rewatch-h">Worth rewatching</h2>
            <p>Scored from passing, how much the win was in play, and safety cars. Never from who won.</p>
          </div>
          <ol>
            {top.map((r, i) => (
              <li key={r.slug}>
                <a href={`#/replay/${r.slug}`}>
                  <span className="n num">{i + 1}</span>
                  <TrackOutline circuit={r.circuit} className="outline" />
                  <span className="rt"><b>{r.race.replace(/ Grand Prix$/, "")} {r.year}</b><span className="rw-why">{watchWhy(watch![r.slug])}</span></span>
                  <WatchScore w={watch![r.slug]} />
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="years-row">
        <div className="years" role="tablist" aria-label="Season">
          {years.map((y) => (
            <button key={y} role="tab" aria-selected={y === year} className={y === year ? "on" : ""} onClick={() => setYear(y)}>{y}</button>
          ))}
        </div>
        {watch && (
          <div className="sortby" role="radiogroup" aria-label="Order">
            <button role="radio" aria-checked={!best} className={best ? "" : "on"} onClick={() => setBest(false)}>By round</button>
            <button role="radio" aria-checked={best} className={best ? "on" : ""} onClick={() => setBest(true)}>Best first</button>
          </div>
        )}
      </div>
      <div className="races" ref={racesRef}>
        {races.filter((r) => r.year === year).sort((a, b) => (best && watch ? (watch[b.slug]?.score ?? 0) - (watch[a.slug]?.score ?? 0) : b.round - a.round)).map((r) => (
          <a key={r.slug} className="racecard" href={`#/replay/${r.slug}`}>
            <TrackOutline circuit={r.circuit} className="outline" />
            <span className="rt">
              <span className="rnd">R{r.round} · {formatDay(r.date)}{readWatched(r.slug) && <em className="seen">Watched</em>}</span>
              <b>{r.race.replace(/ Grand Prix$/, "")}</b>
            </span>
            {watch?.[r.slug] && <WatchScore w={watch[r.slug]} />}
          </a>
        ))}
      </div>
    </section>
  );
}
