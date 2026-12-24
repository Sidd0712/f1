/**
 * Display names for places. The race index stores each venue as an Ergast-style circuit id
 * ("catalunya", "yas_marina"), which is right for matching but not for reading.
 */
const PLACES: Record<string, string> = {
  albert_park: "Albert Park",
  americas: "Austin",
  bahrain: "Bahrain",
  baku: "Baku",
  catalunya: "Catalunya",
  hockenheimring: "Hockenheim",
  hungaroring: "Hungaroring",
  imola: "Imola",
  interlagos: "Interlagos",
  istanbul: "Istanbul",
  jeddah: "Jeddah",
  losail: "Lusail",
  madring: "Madring",
  marina_bay: "Marina Bay",
  miami: "Miami",
  monaco: "Monaco",
  monza: "Monza",
  mugello: "Mugello",
  nurburgring: "Nürburgring",
  portimao: "Portimão",
  red_bull_ring: "Red Bull Ring",
  ricard: "Paul Ricard",
  rodriguez: "Mexico City",
  sepang: "Sepang",
  shanghai: "Shanghai",
  silverstone: "Silverstone",
  sochi: "Sochi",
  spa: "Spa-Francorchamps",
  suzuka: "Suzuka",
  vegas: "Las Vegas",
  villeneuve: "Montréal",
  yas_marina: "Yas Marina",
  zandvoort: "Zandvoort",
};

/** "yas_marina" → "Yas Marina"; names that are already written properly ("São Paulo") pass through. */
export function placeName(s: string | null | undefined): string {
  if (!s) return "";
  const hit = PLACES[s.trim().toLowerCase()];
  if (hit) return hit;
  if (/[A-Z]/.test(s)) return s;
  return s.split(/[_\s]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** team names short enough for a row label: "Red Bull", "Haas", "Racing Bulls" */
export const shortTeam = (t: string) => (t === "RB F1 Team" ? "Racing Bulls" : t).replace(/ Racing$/, "").replace(/ F1 Team$/, "");
