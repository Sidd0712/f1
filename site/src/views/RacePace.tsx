import { useMemo } from "react";
import type { LapState, RaceResult } from "../data";
import { racePace } from "../replay/racepace";

/** After the flag: who was quickest on the day, next to where they finished. */
export function RacePace({ laps, result, colors }: { laps: Record<number, LapState>; result: RaceResult; colors: Record<string, string> }) {
  const rows = useMemo(() => racePace(laps, Object.fromEntries(result.finish.map((f) => [f.code, f.pos]))), [laps, result]);
  if (rows.length < 5) return null;
  const max = Math.max(...rows.map((r) => r.gap), 0.5);
  const top = rows.slice(0, 12);
  const luck = rows.filter((r) => r.vsPace != null && Math.abs(r.vsPace) >= 3).sort((a, b) => b.vsPace! - a.vsPace!);
  return (
    <div className="panel rpace">
      <div className="ph"><h2>Who was quickest</h2><span className="meta">Typical green-flag lap, clean air where we can</span></div>
      <ol>
        {top.map((r) => (
          <li key={r.d}>
            <span className="rk num">{r.paceRank}</span>
            <i style={{ background: colors[r.d] ?? "#888" }} />
            <b>{r.d}</b>
            <span className="rp-bar"><em style={{ width: `${Math.max(2, 100 - (r.gap / max) * 100)}%`, background: colors[r.d] ?? "#888" }} /></span>
            <span className="gp num">{r.paceRank === 1 ? "Quickest" : `+${r.gap.toFixed(2)}s`}</span>
            <span className={`fin num${r.vsPace == null ? "" : r.vsPace >= 2 ? " up" : r.vsPace <= -2 ? " dn" : ""}`}>{r.finish == null ? "DNF" : `P${r.finish}`}</span>
          </li>
        ))}
      </ol>
      {luck.length > 0 && (
        <p className="rpace-note">
          {luck.filter((r) => r.vsPace! > 0).slice(0, 2).map((r) => `${r.d} finished ${r.vsPace} places higher than their pace`).concat(
            luck.filter((r) => r.vsPace! < 0).slice(-2).reverse().map((r) => `${r.d} ${-r.vsPace!} places lower`)).join("; ")}.
        </p>
      )}
      <p className="rpace-foot">Pace is the middle of each driver's laps, measured as the change in their gap to the leader, leaving out lap 1, pit laps and safety cars. Tyre age and fuel aren't evened out, so a driver on an off-sequence strategy can look quicker or slower than they were.</p>
    </div>
  );
}
