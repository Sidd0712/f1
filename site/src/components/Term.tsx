import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { byId } from "../glossary/terms";
import "./info.css";

/** a jargon word with a dotted underline: tap it for the plain-words meaning and a link to the glossary */
export function Term({ id, children }: { id: string; children?: React.ReactNode }) {
  const t = byId[id];
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const pop = useRef<HTMLSpanElement>(null);
  const pid = useId();
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    const shut = () => setOpen(false);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", shut, { passive: true });
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", shut); };
  }, [open]);
  if (!t) return <>{children}</>;
  return (
    <span className="term" ref={box}>
      <button type="button" className="term-b" aria-expanded={open} aria-controls={pid}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const w = Math.min(280, window.innerWidth * 0.78); setAt({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left - 8, window.innerWidth - w - 8)) }); setOpen(!open); }}>
        {children ?? t.term}
      </button>
      {open && createPortal(
        <span ref={pop} className="info-p term-p" id={pid} role="note" style={{ top: at.top, left: at.left }}>
          <b>{t.term}</b> {t.short} <a href={`#/about/words/${t.id}`} onClick={() => setOpen(false)}>All F1 words</a>
        </span>, document.body,
      )}
    </span>
  );
}
