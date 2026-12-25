import "./doors.css";

/** ways on from the home page: each one is a question the site can answer */
export function Doors({ year }: { year?: number }) {
  const doors = [
    { href: "#/lab/grid", h: "What if he started from the back?", p: `Set your own ${year ?? ""} grid and watch the podium odds move.`.replace("  ", " "), go: "Grid Lab" },
    { href: "#/circuits", h: "Which track gives the best race?", p: "Passing, pole wins and safety cars at every circuit since 2018.", go: "Circuits" },
    { href: "#/drivers", h: "Who is quickest in the same car?", p: "Drivers rated with the car taken out, and any two head to head.", go: "Drivers" },
    { href: "#/scorecard", h: "Were we any good?", p: "Every podium call we made, graded after the flag.", go: "Scorecard" },
  ];
  return (
    <section className="band" aria-label="More to explore">
      <div className="wrapx doors">
        {doors.map((d) => <a key={d.href} href={d.href}><b>{d.h}</b><span>{d.p}</span><em>{d.go}</em></a>)}
      </div>
    </section>
  );
}

/** from the drivers to the two groups of people who can undo their work */
export function TrackDoors() {
  return (
    <section aria-label="Pit crews and stewards">
      <nav className="doors two-up">
        <a href="#/drivers/pits"><b>Which crew is quickest?</b><span>Every timed pit stop since 2025, team by team.</span><em>Pit crews</em></a>
        <a href="#/drivers/stewards"><b>Are the stewards consistent?</b><span>Every incident since 2023, and what came of it.</span><em>Stewards' record</em></a>
      </nav>
    </section>
  );
}
