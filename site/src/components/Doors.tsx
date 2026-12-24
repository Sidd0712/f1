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
