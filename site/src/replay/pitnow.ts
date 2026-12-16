import type { Car } from "../data";
import pitloss from "../pitloss.json";

type Check = { stops: number; exact: number; within1: number };
type LossTable = { default: number; circuits: Record<string, { loss: number; n: number; years: number[] }>; check?: Partial<Record<"green" | "sc", Check>> };
const TABLE = pitloss as LossTable;

/** Share of a green-flag stop's cost that a stop under a safety car still costs: the field is crawling, so the lane costs less. */
export const SC_SHARE = 0.55;

/** What a normal stop costs at this circuit, in seconds, measured from past races here (site_export/pitloss.py). */
export function pitLoss(circuit: string): { loss: number; n: number; years: number[]; measured: boolean } {
  const c = TABLE.circuits[circuit];
  return c ? { ...c, measured: true } : { loss: TABLE.default, n: 0, years: [], measured: false };
}

/** How often this call matched the real place after real stops (green flag or safety car). */
export const rejoinCheck = (sc: boolean): Check | null => TABLE.check?.[sc ? "sc" : "green"] ?? null;

export type Neighbour = { d: string; gap: number; cmp: string | null; age: number | null };
export type Rejoin = {
  driver: string;
  /** place now and place straight after the stop */
  from: number;
  to: number;
  loss: number;
  sc: boolean;
  /** seconds behind the leader after the stop */
  lead: number;
  ahead: Neighbour | null;
  behind: Neighbour | null;
  /** cars that would go by while the driver is in the lane, closest first */
  passedBy: string[];
  /** a range on the place, from the loss give or take 2.5 s (a slow or quick stop) */
  range: [number, number];
};

/** Where a driver would come out if they stopped at the end of this lap, with everyone else's gaps frozen as they are. */
export function rejoin(cars: Car[], driver: string, loss: number, sc: boolean): Rejoin | null {
  const run = cars.filter((c) => !c.out && c.pos != null && c.lead != null).sort((a, b) => a.pos! - b.pos!);
  const me = run.find((c) => c.d === driver);
  if (!me) return null;
  const cost = sc ? loss * SC_SHARE : loss;
  const lead = me.lead! + cost;
  const others = run.filter((c) => c.d !== driver);
  const placeAt = (l: number) => others.filter((c) => c.lead! < l).length + 1;
  const to = placeAt(lead);
  const a = others[to - 2], b = others[to - 1];
  const nb = (c: Car | undefined, gap: number): Neighbour | null => (c ? { d: c.d, gap, cmp: c.cmp, age: c.age } : null);
  return {
    driver, from: me.pos!, to, loss: cost, sc, lead,
    ahead: nb(a, a ? lead - a.lead! : 0),
    behind: nb(b, b ? b.lead! - lead : 0),
    passedBy: others.filter((c) => c.lead! > me.lead! && c.lead! < lead).map((c) => c.d),
    range: [placeAt(lead - 2.5), placeAt(lead + 2.5)],
  };
}

