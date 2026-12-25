import { PHOTOS } from "./photos";
import { COUNTER } from "../visits";

export function Footer() {
  return (
    <footer className="foot">
      <p>
        Timing data from <a href="https://openf1.org">OpenF1</a> and <a href="https://github.com/jolpica/jolpica-f1">Jolpica</a>. Circuit outlines from{" "}
        <a href="https://github.com/bacinger/f1-circuits">bacinger/f1-circuits</a> (MIT). This website is unofficial and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V.
        {COUNTER && <> Visits are counted with <a href="https://www.goatcounter.com">GoatCounter</a>, without cookies.</>}
      </p>
      <p>
        Circuit photos from Wikimedia Commons:{" "}
        {PHOTOS.map(([, p], i) => (
          <span key={p.src}>
            {i > 0 && "; "}
            {p.place}, <a href={p.url}>{p.title}</a> by {p.author} ({p.license})
          </span>
        ))}
        . Grid and cars are 3D renders made for this site: generic cars in team colours, on asphalt texture from Poly Haven (CC0).
      </p>
    </footer>
  );
}
