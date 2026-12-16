import { useState } from "react";
import type { Entry, Pred } from "../model/podium";
import "./share.css";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const short = (race: string) => race.replace(/ Grand Prix$/, " GP");

/** the grid as a link: #/lab/grid/<race>/<codes> */
export function shareUrl(raceKey: string, order: Entry[]): string {
  const base = typeof location !== "undefined" ? `${location.origin}${location.pathname}` : "";
  return `${base}#/lab/grid/${raceKey}/${order.map((e) => e.driver).join("-")}`;
}

/** codes from a shared link, as a grid of this field; null when they don't match it */
export function gridFromCodes(codes: string | undefined, base: Entry[]): Entry[] | null {
  if (!codes) return null;
  const xs = codes.toUpperCase().split("-").filter(Boolean);
  const by = new Map(base.map((e) => [e.driver, e]));
  if (xs.length !== base.length || new Set(xs).size !== xs.length || !xs.every((c) => by.has(c))) return null;
  return xs.map((c, i) => ({ ...by.get(c)!, grid: i + 1 }));
}

export function takeText(race: string, order: Entry[], preds: Pred[]): string {
  const top = [...preds].sort((a, b) => b.p - a.p).slice(0, 3);
  const front = order.slice(0, 3).map((e, i) => `P${i + 1} ${e.driver}`).join(", ");
  return `My ${short(race)} grid: ${front}. Podium odds from it: ${top.map((p) => `${p.driver} ${pct(p.p)}`).join(", ")}.`;
}

/** a 1200×630 card for group chats: the front of the grid and the three likeliest on the podium */
export function drawTake(c: HTMLCanvasElement, race: string, sub: string, order: Entry[], preds: Pred[], colors: Record<string, { color: string }>) {
  const W = 1200, H = 630, x = c.getContext("2d");
  c.width = W; c.height = H;
  if (!x) return;
  const font = (w: number, s: number) => `${w} ${s}px -apple-system, "SF Pro Display", Inter, "Segoe UI", Roboto, sans-serif`;
  x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#fff"; x.font = font(600, 22); x.fillText("undercut", 64, 72);
  x.fillStyle = "#e10600"; x.fillRect(64, 84, 28, 3);
  x.fillStyle = "#ffffffa0"; x.font = font(400, 22); x.fillText(sub, 64, 140);
  x.fillStyle = "#fff"; x.font = font(600, 54); x.fillText(`My ${short(race)} grid`, 64, 200);
  // grid: P1-P10 in two staggered columns
  order.slice(0, 10).forEach((e, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const gx = 64 + col * 250, gy = 240 + row * 60 + col * 28;
    x.fillStyle = "#1c1c1e"; x.beginPath(); x.roundRect(gx, gy, 232, 50, 12); x.fill();
    x.fillStyle = colors[e.driver]?.color ?? "#888"; x.fillRect(gx + 12, gy + 11, 4, 28);
    x.fillStyle = "#ffffff80"; x.font = font(500, 18); x.fillText(`P${i + 1}`, gx + 28, gy + 32);
    x.fillStyle = "#fff"; x.font = font(600, 22); x.fillText(e.driver, gx + 78, gy + 33);
  });
  // podium odds
  const top = [...preds].sort((a, b) => b.p - a.p).slice(0, 3);
  x.fillStyle = "#ffffffa0"; x.font = font(500, 20); x.fillText("Most likely on the podium", 660, 270);
  top.forEach((p, i) => {
    const y = 330 + i * 92;
    x.fillStyle = colors[p.driver]?.color ?? "#888"; x.beginPath(); x.arc(684, y - 12, 9, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#fff"; x.font = font(600, 34); x.fillText(p.driver, 708, y);
    x.font = font(300, 64); const t = pct(p.p); x.fillText(t, W - 64 - x.measureText(t).width, y + 8);
    x.fillStyle = "#ffffff80"; x.font = font(400, 18); x.fillText(`from P${p.grid}`, 708, y + 28);
  });
  x.fillStyle = "#ffffff60"; x.font = font(400, 16); x.fillText("Podium odds from the Undercut model. Unofficial.", 64, H - 28);
}

export function ShareTake({ race, raceKey, sub, order, preds, colors }: { race: string; raceKey: string; sub: string; order: Entry[]; preds: Pred[]; colors: Record<string, { color: string }> }) {
  const [msg, setMsg] = useState("");
  const url = shareUrl(raceKey, order);
  const text = takeText(race, order, preds);
  const copy = async (s: string, done: string) => {
    try { await navigator.clipboard.writeText(s); setMsg(done); } catch { setMsg("Couldn't copy here. Select the text above and copy it."); }
  };
  const image = async () => {
    const c = document.createElement("canvas");
    drawTake(c, race, sub, order, preds, colors);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
    if (!blob) return setMsg("Couldn't make the image in this browser.");
    const file = new File([blob], `undercut-${raceKey}.png`, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text: `${text} ${url}` }); return setMsg(""); } catch { /* cancelled */ return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg("Image saved.");
  };
  return (
    <div className="share panel">
      <div className="ph"><h2>Share your take</h2></div>
      <p className="take">{text}</p>
      <div className="row">
        <button className="btn" onClick={() => copy(`${text} ${url}`, "Copied your take and the link.")}>Copy my take</button>
        <button className="ghost" onClick={() => copy(url, "Link copied. It opens Grid Lab on this exact grid.")}>Copy link</button>
        <button className="ghost" onClick={image}>Share image</button>
      </div>
      <p className="msg" role="status">{msg}</p>
    </div>
  );
}
