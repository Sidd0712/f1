import { useEffect, useId, useRef, useState } from "react";
import "./info.css";

/** a small "?" that opens a one-paragraph explanation; tap again, tap away or press Escape to close */
export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<"l" | "r">("r");
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <span className="info" ref={box}>
      <button type="button" className="info-b" aria-label={`What is ${label}?`} aria-expanded={open} aria-controls={id} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setSide(r.left < window.innerWidth / 2 ? "l" : "r"); setOpen(!open); }}>?</button>
      {open && <span className={`info-p ${side}`} id={id} role="note">{children}</span>}
    </span>
  );
}
