import { Info } from "./Info";

const pct = (v: number) => `${Math.round(v * 100)}%`;

export const MODEL_HELP = "Our chance this driver finishes in the top 3. It weighs the grid slot, the team's recent race and qualifying form, and how the driver compares with their teammate. Across the field the chances add up to 3, one for each podium place.";
export const slotHelp = (grid: number) => `How often a car starting P${grid} has finished on the podium in past races, whoever was driving. It's the number to beat: if ours is higher, we rate this driver above an average car in that slot. Before qualifying the slot is only our projection, so this number is pulled closer to the rest of the field, like our own.`;
export const usualLabel = (grid: number) => `Usual from P${grid}`;

/** model chance next to the usual rate for the grid slot, with a plain explanation of each */
export function ChanceSplit({ p, baseline, grid, label = "Podium chance" }: { p: number; baseline: number; grid: number; label?: string }) {
  const same = pct(p) === pct(baseline);
  return (
    <div className="split">
      <div><span>{label}<Info label="podium chance">{MODEL_HELP}</Info></span><b>{pct(p)}</b></div>
      <div className={same ? "same" : undefined}>
        <span>{usualLabel(grid)}<Info label={`usual from P${grid}`}>{slotHelp(grid)}</Info></span>
        <b>{same ? "Same" : pct(baseline)}</b>
      </div>
    </div>
  );
}
