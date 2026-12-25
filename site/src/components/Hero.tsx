import type { ReactNode } from "react";
import { circuitPhoto, type Photo } from "./photos";
import { isNight, tileUrl, tilesFor, trackGeo } from "../replay/track";
import tracks from "../tracks.json";
import "./hero.css";

/** the photo at the width this screen needs: it covers the whole window, so a tall phone needs far more than its own width */
function CoverPhoto({ photo, className }: { photo: Photo; className?: string }) {
  return <img className={className} src={photo.src} srcSet={photo.srcSet} sizes="(max-width: 820px) max(100vw, 100vh), max(100vw, 178vh)" alt="" decoding="async" />;
}

export function Hero({ circuit, title, subtitle, aside, dock, track = true }: { /** draw the circuit where there is no photo of it */ track?: boolean; circuit: string; title: string; subtitle?: ReactNode; aside?: ReactNode; dock?: ReactNode }) {
  const photo = circuitPhoto(circuit);
  const outline = track && !photo.author ? (tracks as Record<string, string>)[circuit] : undefined;
  return (
    <div className={`hero2${photo.author ? "" : " render"}`}>
      <CoverPhoto className="hero-bg" photo={photo} />
      <div className="scrim" aria-hidden="true" />
      {outline && <svg className="hero-track" viewBox="0 0 300 170" aria-hidden="true"><path d={outline} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" pathLength={1000} /></svg>}
      <div className="hero-c">
        {subtitle && <p className="hero-sub">{subtitle}</p>}
        <h1 className="hero-h">{title}</h1>
      </div>
      {aside && <div className="hero-aside">{aside}</div>}
      {dock && <div className="dock">{dock}</div>}
    </div>
  );
}

/** The circuit from above on satellite imagery, cropped to fill, with its outline traced faintly. Null without imagery. */
export function SatImage({ circuit }: { circuit: string }) {
  const g = trackGeo(circuit);
  if (!g || !tileUrl(0, 0, 0)) return null;
  const box: [number, number, number, number] = [-120, -110, 420, 280];
  const tiles = tilesFor(g, box, typeof devicePixelRatio === "number" && devicePixelRatio > 1 ? 5 : 3);
  const d = (tracks as Record<string, string>)[circuit];
  return (
    <svg className={`sat-img${isNight(circuit) ? " night" : ""}`} viewBox="-60 -50 420 270" preserveAspectRatio="xMidYMid slice">
      {tiles.map((t) => <image key={`${t.z}/${t.x}/${t.y}`} href={tileUrl(t.z, t.x, t.y)!} x={t.sx} y={t.sy} width={t.size + 0.1} height={t.size + 0.1} preserveAspectRatio="none" />)}
      {d && <path d={d} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".8" strokeLinejoin="round" />}
    </svg>
  );
}

/** The same circuit photo as the hero, fixed behind any page without one; a race's own page uses its satellite view. */
export function Backdrop({ circuit, satellite = false }: { circuit: string; satellite?: boolean }) {
  const sat = satellite && trackGeo(circuit) && tileUrl(0, 0, 0) ? <SatImage circuit={circuit} /> : null;
  return (
    <div className={`backdrop${sat ? " is-sat" : ""}`} aria-hidden="true">
      {sat ?? <CoverPhoto photo={circuitPhoto(circuit)} />}
      <div className="scrim" />
    </div>
  );
}
