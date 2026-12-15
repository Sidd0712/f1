import { useEffect, useRef, useState } from "react";

/** Five red lights come on one by one, then go out together, then onDone fires. */
export function StartLights({ onDone }: { onDone: () => void }) {
  const [on, setOn] = useState(0);
  const [out, setOut] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (out) { const t = setTimeout(() => done.current(), 450); return () => clearTimeout(t); }
    const t = setTimeout(() => (on < 5 ? setOn(on + 1) : setOut(true)), on < 5 ? 380 : 700);
    return () => clearTimeout(t);
  }, [on, out]);
  return (
    <div className={`lights ${out ? "go" : ""}`} role="status" aria-label={out ? "Lights out" : `${on} of 5 lights on`}>
      <div className="gantry">
        {[0, 1, 2, 3, 4].map((i) => <span key={i} className={!out && i < on ? "lit" : ""}><i /><i /></span>)}
      </div>
      {out && <b>Lights out</b>}
      <button className="ctl" onClick={() => done.current()}>Skip</button>
    </div>
  );
}
