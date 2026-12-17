import { useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import "./tower.css";
import "./mine.css";

export type Column = { key: string; label: string; align?: "left" | "right"; hideSm?: boolean };
export type TowerRow = { pos: number | null; code: string; color: string; cells: Record<string, ReactNode>; name?: string; dim?: boolean; hot?: boolean; mine?: "driver" | "team" | null };

const SPRING = { type: "spring", stiffness: 420, damping: 38, mass: 0.8 } as const;

export function Tower({ columns, rows, label }: { columns: Column[]; rows: TowerRow[]; label?: string }) {
  // Remember each car's last place so a car that gains places gets a flash in its team colour.
  const last = useRef(new Map<string, number>());
  const gains = useRef(new Map<string, number>());
  for (const r of rows) {
    const was = last.current.get(r.code);
    if (r.pos != null && was != null && r.pos < was) gains.current.set(r.code, (gains.current.get(r.code) ?? 0) + 1);
    if (r.pos != null) last.current.set(r.code, r.pos);
  }
  return (
    <table className="tower" aria-label={label}>
      <thead>
        <tr>
          <th className="r">Pos</th>
          <th aria-hidden="true"></th>
          <th>Driver</th>
          {columns.map((c) => (
            <th key={c.key} className={`${c.align === "right" ? "r" : ""} ${c.hideSm ? "hide-sm" : ""}`}>{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const g = gains.current.get(r.code) ?? 0;
          return (
            <motion.tr layout="position" transition={SPRING} key={r.code} className={`${r.dim ? "out" : ""} ${r.hot ? "hot" : ""} ${r.mine === "driver" ? "is-mine" : r.mine === "team" ? "is-mate" : ""}`} style={{ ["--tc" as string]: r.color }}>
              <td className="p">{r.pos ?? "–"}</td>
              <td className="s"><i data-testid={`stripe-${r.code}`} style={{ background: r.color, color: r.color }} /></td>
              <td className="c">{g > 0 && <i className="gain" key={g} aria-hidden="true" />}{r.code}{r.name && <small className="nm">{r.name}</small>}</td>
              {columns.map((c) => (
                <td key={c.key} className={`${c.align === "right" ? "r" : ""} ${c.hideSm ? "hide-sm" : ""}`}>{r.cells[c.key]}</td>
              ))}
            </motion.tr>
          );
        })}
      </tbody>
    </table>
  );
}
