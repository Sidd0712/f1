import type { ReactNode } from "react";
import { circuitPhoto } from "./photos";
import "./hero.css";

export function Hero({ circuit, title, subtitle, aside, dock }: { circuit: string; title: string; subtitle?: ReactNode; aside?: ReactNode; dock?: ReactNode }) {
  const photo = circuitPhoto(circuit);
  return (
    <div className={`hero2${photo.author ? "" : " render"}`}>
      <img className="hero-bg" src={photo.src} alt="" />
      <div className="hero-c">
        {subtitle && <p className="hero-sub">{subtitle}</p>}
        <h1 className="hero-h">{title}</h1>
      </div>
      {aside && <div className="hero-aside">{aside}</div>}
      {dock && <div className="dock">{dock}</div>}
    </div>
  );
}
