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

export type CardSize = "wide" | "story";
const SIZES: Record<CardSize, [number, number]> = { wide: [1200, 630], story: [1080, 1920] };

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    if (typeof Image === "undefined") return done(null);
    const im = new Image();
    im.onload = () => done(im);
    im.onerror = () => done(null);
    im.src = src;
  });
}

/** the logo mark, drawn the same way as components/Logo.tsx */
function mark(x: CanvasRenderingContext2D, left: number, top: number, size: number) {
  const k = size / 64;
  x.save(); x.translate(left, top); x.scale(k, k);
  x.lineWidth = 6; x.lineCap = "round"; x.lineJoin = "round";
  x.strokeStyle = "#fff"; x.beginPath(); x.moveTo(11, 16); x.lineTo(11, 32); x.arc(32, 32, 21, Math.PI, 0, true); x.lineTo(53, 22); x.stroke();
  x.strokeStyle = "#ff3b30"; x.beginPath(); x.moveTo(24, 24); x.lineTo(24, 32); x.arc(32, 32, 8, Math.PI, 0, true); x.lineTo(40, 8); x.stroke();
  x.restore();
}

/**
 * A card for group chats (1200×630) or Stories (1080×1920): the circuit photo, graded dark like the
 * site's hero, the front of your grid, and the three likeliest on the podium in big light numbers.
 */
export async function drawTake(c: HTMLCanvasElement, race: string, sub: string, order: Entry[], preds: Pred[], colors: Record<string, { color: string }>, photo?: string, size: CardSize = "wide") {
  const [W, H] = SIZES[size];
  const tall = size === "story";
  const x = c.getContext("2d");
  c.width = W; c.height = H;
  if (!x) return;
  const font = (w: number, s: number) => `${w} ${s}px -apple-system, "SF Pro Display", Inter, "Segoe UI", Roboto, sans-serif`;
  const col = (d: string) => colors[d]?.color ?? "#888";
  x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
  const img = photo ? await loadImage(photo) : null;
  if (img) {
    // cover-fit, then the same dark grade the hero uses
    const r = Math.max(W / img.width, H / img.height), iw = img.width * r, ih = img.height * r;
    x.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
    x.fillStyle = "#000000a6"; x.fillRect(0, 0, W, H);
  }
  const g = tall ? x.createLinearGradient(0, H * 0.35, 0, H) : x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, "#00000000"); g.addColorStop(1, "#000000e6");
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  const m = tall ? 88 : 64;
  mark(x, m, tall ? 110 : 52, tall ? 44 : 30);
  x.fillStyle = "#fff"; x.font = font(600, tall ? 36 : 24); x.fillText("undercut", m + (tall ? 56 : 38), tall ? 146 : 76);
  x.fillStyle = "#ffffffb8"; x.font = font(400, tall ? 30 : 22); x.fillText(sub, m, tall ? 300 : 150);
  x.fillStyle = "#fff"; x.font = font(600, tall ? 92 : 58); x.fillText(`My ${short(race)} grid`, m, tall ? 400 : 212);

  // the front of the grid: one line of positions, team colour above each code
  const front = order.slice(0, tall ? 6 : 5);
  const step = tall ? (W - 2 * m) / 3 : 112;
  front.forEach((e, i) => {
    const gx = m + (tall ? (i % 3) * step : i * step), gy = tall ? 500 + Math.floor(i / 3) * 150 : 270;
    x.fillStyle = col(e.driver); x.fillRect(gx, gy, tall ? 56 : 40, 4);
    x.fillStyle = "#ffffff90"; x.font = font(500, tall ? 26 : 17); x.fillText(`P${i + 1}`, gx, gy + (tall ? 44 : 32));
    x.fillStyle = "#fff"; x.font = font(600, tall ? 44 : 28); x.fillText(e.driver, gx, gy + (tall ? 96 : 66));
  });

  // the likeliest three: the numbers carry the card
  const top = [...preds].sort((a, b) => b.p - a.p).slice(0, 3);
  const ox = tall ? m : 700, oy = tall ? 1000 : 150, rowH = tall ? 230 : 140;
  x.fillStyle = "#ffffffb8"; x.font = font(500, tall ? 30 : 20); x.fillText("Most likely on the podium", ox, oy);
  x.font = font(200, tall ? 168 : 96);
  // codes line up on one edge, whatever the width of each number
  const tw = Math.max(...top.map((p) => x.measureText(pct(p.p)).width));
  top.forEach((p, i) => {
    const y = oy + (tall ? 190 : 110) + i * rowH;
    const t = pct(p.p);
    x.fillStyle = "#fff"; x.font = font(200, tall ? 168 : 96); x.fillText(t, ox - 6, y);
    x.fillStyle = col(p.driver); x.fillRect(ox + tw + 18, y - (tall ? 108 : 64), 4, tall ? 100 : 60);
    x.fillStyle = "#fff"; x.font = font(600, tall ? 46 : 28); x.fillText(p.driver, ox + tw + 36, y - (tall ? 56 : 32));
    x.fillStyle = "#ffffff90"; x.font = font(400, tall ? 28 : 18); x.fillText(`from P${p.grid}`, ox + tw + 36, y - (tall ? 14 : 6));
  });
  x.fillStyle = "#ffffff70"; x.font = font(400, tall ? 24 : 15); x.fillText("Podium odds from the Undercut model · unofficial fan project", m, H - (tall ? 90 : 30));
}

export function ShareTake({ race, raceKey, sub, order, preds, colors, photo }: { race: string; raceKey: string; sub: string; order: Entry[]; preds: Pred[]; colors: Record<string, { color: string }>; photo?: string }) {
  const [msg, setMsg] = useState("");
  const url = shareUrl(raceKey, order);
  const text = takeText(race, order, preds);
  const copy = async (s: string, done: string) => {
    try { await navigator.clipboard.writeText(s); setMsg(done); } catch { setMsg("Couldn't copy here. Select the text above and copy it."); }
  };
  const image = async (size: CardSize) => {
    const c = document.createElement("canvas");
    await drawTake(c, race, sub, order, preds, colors, photo, size);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
    if (!blob) return setMsg("Couldn't make the image in this browser.");
    const file = new File([blob], `undercut-${raceKey}${size === "story" ? "-story" : ""}.png`, { type: "image/png" });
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
        <button className="ghost" onClick={() => image("wide")}>Share image</button>
        <button className="ghost" onClick={() => image("story")}>Story image</button>
      </div>
      <p className="msg" role="status">{msg}</p>
    </div>
  );
}
