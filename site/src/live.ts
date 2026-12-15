import { useEffect, useState } from "react";

// The laptop's live server (python -m live.serve) serves this site and live/state.json on the home Wi-Fi.
// GitHub Pages has no such file, so an answer here means this device is reaching the laptop.
export const liveUrl = () => `${import.meta.env.BASE_URL}live/state.json`;

export function useLiveHere(): boolean {
  const [here, setHere] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch(liveUrl(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setHere(Boolean(j?.meta)))
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return here;
}
