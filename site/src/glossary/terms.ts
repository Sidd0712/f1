/** Plain-words glossary for people new to F1. `short` is what the inline popover shows; `long` adds detail on the glossary page. */
export type Term = { id: string; term: string; also?: string[]; group: Group; short: string; long?: string; see?: string[] };
export type Group = "Race" | "Pit stops" | "Tyres" | "Weekend" | "On this site";

export const GROUPS: Group[] = ["Race", "Pit stops", "Tyres", "Weekend", "On this site"];

export const TERMS: Term[] = [
  // race
  { id: "gap", term: "Gap and interval", group: "Race", short: "The gap is how far a car is behind the leader, in seconds. The interval is how far it is behind the car directly in front.", long: "TV graphics switch between the two. A 1.0 s interval at the end of a lap means the car crossed the line one second after the car ahead." },
  { id: "dirty-air", term: "Dirty air", group: "Race", short: "Turbulent air coming off a car. A car following closely loses grip in corners and its tyres get hot, which is why overtaking is hard even for a quicker car.", see: ["pass-chance"] },
  { id: "overtake-mode", term: "Overtake mode (was DRS)", also: ["DRS"], group: "Race", short: "A boost the chasing car can use when it is close behind. From 2026 it is extra electrical power; before 2026 it was DRS, a flap on the rear wing that opened to cut drag on the straights.", long: "Older races in Replay, before 2026, used DRS. Either way it is why a car within about a second of the one ahead has a real chance to pass on the next straight." },
  { id: "safety-car", term: "Safety car", also: ["SC"], group: "Race", short: "A road car that leads the field at low speed after a crash or debris. Nobody may overtake, and the gaps between cars shrink to almost nothing.", long: "Because everyone is going slowly, a pit stop costs much less time under a safety car, so many teams stop then. That is why a safety car can turn a race upside down.", see: ["vsc", "pit-loss"] },
  { id: "vsc", term: "Virtual safety car", also: ["VSC"], group: "Race", short: "Like a safety car but with no car on track: every driver must slow to a set pace, so the gaps stay roughly as they were.", see: ["safety-car"] },
  { id: "red-flag", term: "Red flag", group: "Race", short: "The race is stopped and cars return to the pit lane. Teams may change tyres while it is stopped, which is a free pit stop." },
  { id: "lapped", term: "Lapped", group: "Race", short: "Overtaken by the leader, so a full lap down. Lapped cars still finish and get a place; results show them as \"+1 Lap\"." },
  { id: "dnf", term: "DNF", also: ["Retired", "Out"], group: "Race", short: "Did not finish: the car stopped before the end, from a crash or a failure. On this site a retirement counts as finishing behind in head to heads." },
  { id: "track-position", term: "Track position", group: "Race", short: "Simply being ahead on the road. Because passing is hard, being in front is often worth more than being a little quicker." },
  // pit stops
  { id: "pit-loss", term: "Pit loss", also: ["A stop costs"], group: "Pit stops", short: "The time a pit stop costs compared with staying out: the slow trip down the pit lane plus the stop itself. Usually 18 to 25 seconds, and it depends on the track.", long: "Pit now? in Replay uses this to work out where a driver would rejoin if they stopped on that lap. We measure it from real stops at each circuit.", see: ["safety-car"] },
  { id: "undercut", term: "Undercut", group: "Pit stops", short: "Stopping before the car ahead. Your fresh tyres are quicker for a few laps while they are still on old ones, so you can be ahead once they stop too.", long: "It is the most common way to pass in the pits. Across our races since 2018 it worked far more often than the overcut. See Pit duels in the Lab and in Replay.", see: ["overcut", "pit-loss"] },
  { id: "overcut", term: "Overcut", group: "Pit stops", short: "The opposite of the undercut: staying out longer than the car ahead and hoping your pace on old tyres, or their traffic, gets you in front.", long: "It works best when new tyres take a few laps to warm up, or when the car that stopped first comes out behind slower cars.", see: ["undercut"] },
  { id: "in-out-lap", term: "In-lap and out-lap", group: "Pit stops", short: "The in-lap is the lap a driver drives into the pits; the out-lap is the first lap after the stop. Both are slow, and the out-lap is where the undercut is won or lost." },
  { id: "box", term: "Box", group: "Pit stops", short: "Radio word for \"come into the pits this lap\". \"Box, box\" is the call to stop." },
  { id: "stint", term: "Stint", group: "Pit stops", short: "The laps a driver does on one set of tyres, between stops. A two-stop race has three stints." },
  // tyres
  { id: "compounds", term: "Soft, medium, hard", also: ["Compound"], group: "Tyres", short: "The three dry tyres, shown red, yellow and white. Softer is quicker but wears out sooner. In a dry race each driver must use at least two of them.", see: ["wets"] },
  { id: "wets", term: "Intermediates and wets", group: "Tyres", short: "Treaded tyres for rain: green intermediates for a damp track, blue wets for heavy rain. Using them lifts the two-compound rule." },
  { id: "deg", term: "Tyre wear", also: ["Degradation", "Deg"], group: "Tyres", short: "How much slower a tyre gets each lap as it wears. High wear means more stops; the Lab shows it for each circuit.", see: ["stint"] },
  { id: "tyre-age", term: "Tyre age", group: "Tyres", short: "How many laps a set of tyres has done. Older tyres are slower, which is why a car on fresh tyres can close in fast." },
  // weekend
  { id: "qualifying", term: "Qualifying", also: ["Pole"], group: "Weekend", short: "Saturday's timed session that sets the starting grid. Fastest lap starts first, which is called pole position." },
  { id: "sprint", term: "Sprint", group: "Weekend", short: "A short race of about 100 km on some weekends, with points for the top eight. It does not set the grid for Sunday." },
  { id: "grid-penalty", term: "Grid penalty", group: "Weekend", short: "Places a driver is moved back on the grid, usually for using too many engine parts or for an earlier offence." },
  { id: "parc-ferme", term: "Parc fermé", group: "Weekend", short: "Rules that freeze the car's set-up from qualifying to the race, so teams can't build a separate car for each." },
  // site
  { id: "pass-chance", term: "Pass chance", group: "On this site", short: "Our chance that the car behind gets past in the next five laps, from thousands of real battles at the same gap and tyre difference." },
  { id: "podium-chance", term: "Podium chance", group: "On this site", short: "Our chance a driver finishes in the top three, worked out before the race. A 30% chance should come true about 3 times in 10; How we know checks that." },
  { id: "watch-score", term: "Worth watching", group: "On this site", short: "A 1 to 10 score for how good a race is to rewatch, from passing, how long the win was in play, and safety cars. It never shows who won." },
  { id: "head-to-head", term: "Head to head", group: "On this site", short: "Two drivers compared across every race they both started: who finished ahead and who passed whom on track." },
];

export const byId = Object.fromEntries(TERMS.map((t) => [t.id, t])) as Record<string, Term>;

/** terms whose name, other names or text contain the query, names first */
export function searchTerms(q: string): Term[] {
  const s = q.trim().toLowerCase();
  if (!s) return TERMS;
  const name = (t: Term) => [t.term, ...(t.also ?? [])].some((x) => x.toLowerCase().includes(s));
  return [...TERMS.filter(name), ...TERMS.filter((t) => !name(t) && `${t.short} ${t.long ?? ""}`.toLowerCase().includes(s))];
}
