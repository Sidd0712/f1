import { PHOTOS } from "./photos";

export function Footer() {
  return (
    <footer className="foot">
      <nav aria-label="More pages"><a href="#/about">How we know</a><a href="#/about/words">F1 in plain words</a><a href="#/lab/grid">Grid Lab</a><a href="#/drivers/stewards">Stewards' record</a><a href="#/drivers/pits">Pit crews</a><a href="#/testing">Testing</a></nav>
      <p>
        Timing data from <a href="https://openf1.org">OpenF1</a> and <a href="https://github.com/jolpica/jolpica-f1">Jolpica</a>. Circuit outlines from{" "}
        <a href="https://github.com/bacinger/f1-circuits">bacinger/f1-circuits</a> (MIT). Unofficial. Not associated with the Formula 1 companies.
      </p>
      <details>
      <summary>Photo and image credits</summary>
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
      </details>
    </footer>
  );
}
