import type { CalendarEntry } from "../data";

// The 2027 calendar as announced on 16 Sep 2026 (FIA). Used only until the export carries the Jolpica copy,
// which has session times; here the race and sprint fields hold the day only.
type Row = [round: number, race: string, location: string, circuitId: string, circuit: string, raceDay: string, sprint: boolean];
const ROWS_2027: Row[] = [
  [1, "Bahrain Grand Prix", "Sakhir", "bahrain", "Bahrain International Circuit", "2027-03-14", true],
  [2, "Saudi Arabian Grand Prix", "Jeddah", "jeddah", "Jeddah Corniche Circuit", "2027-03-21", false],
  [3, "Australian Grand Prix", "Melbourne", "albert_park", "Albert Park Grand Prix Circuit", "2027-04-04", true],
  [4, "Japanese Grand Prix", "Suzuka", "suzuka", "Suzuka Circuit", "2027-04-11", true],
  [5, "Chinese Grand Prix", "Shanghai", "shanghai", "Shanghai International Circuit", "2027-04-18", false],
  [6, "Miami Grand Prix", "Miami", "miami", "Miami International Autodrome", "2027-05-02", false],
  [7, "Canadian Grand Prix", "Montreal", "villeneuve", "Circuit Gilles Villeneuve", "2027-05-23", true],
  [8, "Monaco Grand Prix", "Monte Carlo", "monaco", "Circuit de Monaco", "2027-06-06", true],
  [9, "Portuguese Grand Prix", "Portimão", "portimao", "Autódromo Internacional do Algarve", "2027-06-20", false],
  [10, "British Grand Prix", "Silverstone", "silverstone", "Silverstone Circuit", "2027-07-04", true],
  [11, "Austrian Grand Prix", "Spielberg", "red_bull_ring", "Red Bull Ring", "2027-07-11", false],
  [12, "Belgian Grand Prix", "Spa", "spa", "Circuit de Spa-Francorchamps", "2027-07-25", false],
  [13, "Hungarian Grand Prix", "Budapest", "hungaroring", "Hungaroring", "2027-08-01", false],
  [14, "Italian Grand Prix", "Monza", "monza", "Autodromo Nazionale di Monza", "2027-09-05", true],
  [15, "Spanish Grand Prix", "Madrid", "madring", "Madring", "2027-09-12", false],
  [16, "Azerbaijan Grand Prix", "Baku", "baku", "Baku City Circuit", "2027-09-26", false],
  [17, "Turkish Grand Prix", "Istanbul", "istanbul", "Istanbul Park", "2027-10-03", false],
  [18, "Singapore Grand Prix", "Marina Bay", "marina_bay", "Marina Bay Street Circuit", "2027-10-10", false],
  [19, "United States Grand Prix", "Austin", "americas", "Circuit of the Americas", "2027-10-24", false],
  [20, "Mexico City Grand Prix", "Mexico City", "rodriguez", "Autódromo Hermanos Rodríguez", "2027-10-31", false],
  [21, "São Paulo Grand Prix", "São Paulo", "interlagos", "Autódromo José Carlos Pace", "2027-11-07", true],
  [22, "Las Vegas Grand Prix", "Las Vegas", "vegas", "Las Vegas Strip Street Circuit", "2027-11-20", false],
  [23, "Qatar Grand Prix", "Lusail", "losail", "Lusail International Circuit", "2027-12-05", true],
  [24, "Abu Dhabi Grand Prix", "Abu Dhabi", "yas_marina", "Yas Marina Circuit", "2027-12-12", true],
];

const dayBefore = (d: string) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);

export const FALLBACK: CalendarEntry[] = ROWS_2027.map(([round, race, location, circuitId, circuit, day, sprint]) => ({
  year: 2027, round, race, location, circuitId, circuit, sessions: { quali: null, sprint: sprint ? dayBefore(day) : null, race: day },
}));

/** pre-season testing, first and last day */
export const TESTING: Record<number, { from: string; to: string; place: string }> = {
  2027: { from: "2027-02-24", to: "2027-02-27", place: "Bahrain" },
};

/** rounds the press flagged as at risk when the calendar came out */
export const AT_RISK: Record<number, string[]> = { 2027: ["bahrain", "jeddah", "losail", "yas_marina"] };

/** the export's calendar, plus the built-in one for any later season it doesn't carry yet */
export function fullCalendar(calendar: CalendarEntry[]): CalendarEntry[] {
  const top = Math.max(0, ...calendar.map((c) => c.year));
  return [...calendar, ...FALLBACK.filter((c) => c.year > top)];
}

/** when a race ends, near enough: a timed start + 3 h, or the end of a day-only date */
export function raceEnd(c: CalendarEntry): number | null {
  const r = c.sessions.race;
  if (!r) return null;
  return r.length <= 10 ? Date.parse(r) + 30 * 3600e3 : Date.parse(r) + 3 * 3600e3;
}
