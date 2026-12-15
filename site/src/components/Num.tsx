import { useEffect, useRef, useState } from "react";
import { animate } from "motion/react";

const calm = () => typeof window === "undefined" || !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that rolls to its new value instead of jumping. The first value shows as is. */
export function Num({ value, format }: { value: number; format: (v: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (calm() || from.current === value) { from.current = value; setShown(value); return; }
    const ctl = animate(from.current, value, { duration: 0.6, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => { from.current = v; setShown(v); } });
    return () => ctl.stop();
  }, [value]);
  return <>{format(shown)}</>;
}
