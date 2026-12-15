export function LabTabs({ on }: { on: "strategy" | "grid" }) {
  return (
    <nav className="labtabs" aria-label="Lab pages">
      <a href="#/lab" className={on === "strategy" ? "on" : ""} aria-current={on === "strategy" ? "page" : undefined}>Strategy Lab</a>
      <a href="#/lab/grid" className={on === "grid" ? "on" : ""} aria-current={on === "grid" ? "page" : undefined}>Grid Lab</a>
    </nav>
  );
}
