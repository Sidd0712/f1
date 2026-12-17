import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SiteIndex } from "../data";
import { lineups, setMine, useMine } from "../mine";
import "./mine.css";

/**
 * "Your driver": one button that opens a sheet of this season's line-ups. The choice stays on this device and
 * every page leads with that driver: their row is lit in tables, their dot is always named on the Replay map.
 */
export function MinePicker({ index, name = (c) => c, label = "Your driver", roster }: { index: SiteIndex; name?: (code: string) => string; label?: string; roster?: { driver: string; team: string }[] }) {
  const mine = useMine();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const teams = lineups(index, roster);
  const color = teams.find((t) => t.team === mine?.team)?.color ?? "#888";
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    sheet.current?.querySelector<HTMLButtonElement>("button[aria-pressed=true], .mp-team button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button className={`mp-open${mine ? " set" : ""}`} style={{ ["--tc" as string]: color }} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {mine ? <><i aria-hidden="true" /><span className="mp-k">{label}</span><b>{name(mine.driver)}</b></> : <><span className="mp-plus" aria-hidden="true">+</span>Pick your driver</>}
      </button>
      {open && createPortal(
        <div className="mp-scrim" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="mp-sheet" role="dialog" aria-modal="true" aria-label="Pick your driver" ref={sheet}>
            <div className="mp-head">
              <h2>Your driver</h2>
              <p>Their row leads in tables and their car is always named on the map. Saved on this device only.</p>
            </div>
            <div className="mp-grid">
              {teams.map((t) => (
                <div className="mp-team" key={t.team} style={{ ["--tc" as string]: t.color }}>
                  <span className="mp-tn">{t.team}</span>
                  {t.drivers.map((d) => (
                    <button key={d} aria-pressed={mine?.driver === d} onClick={() => { setMine({ driver: d, team: t.team }); setOpen(false); }}>
                      <i aria-hidden="true" />{name(d)}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="mp-foot">
              {mine && <button className="mp-clear" onClick={() => { setMine(null); setOpen(false); }}>No driver</button>}
              <button className="mp-done" onClick={() => setOpen(false)}>Done</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
