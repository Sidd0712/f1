"""Head to head for every pair of drivers who raced each other, from the race files the export writes.

    python -m site_export.rivals site/public/data

For each pair with at least MIN_RACES races together:
  races     races both started
  ahead     [a, b] times each finished ahead of the other (a retirement counts as behind; both out counts for nobody)
  passes    [a, b] on-track passes on each other: ahead at the end of a lap after being behind at the end of the
            one before, neither stopping on either lap, no safety car
  last      the latest meetings, newest first: [slug, finish a, finish b]
  best      the race where each finished furthest ahead of the other: [slug, places] per driver
Pairs are keyed "AAA-BBB" in alphabetical order. Codes repeat across eras only for the same driver here.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from site_export.pitloss import race_laps

MIN_RACES = 5
LAST = 6


def finished(status: str | None) -> bool:
    """Classified at the flag: "Finished", "Lapped" or "+n Lap(s)"; anything else is a retirement or worse."""
    return status is None or status == "Finished" or "Lap" in status


def timed(laps: dict[int, dict]) -> dict[int, dict]:
    """The laps whose running order can be trusted. Under a red flag the feed can lose half the field for a lap and
    shuffle the one before it; both would otherwise read as dozens of passes."""
    seen = {n: {c["d"]: c["pos"] for c in laps[n]["cars"] if not c.get("out") and c.get("pos")} for n in laps}
    last = {d: n for n in sorted(seen) for d in seen[n]}
    bad = {n for n in range(1, max(seen, default=0)) if sum(m > n and d not in seen.get(n, {}) for d, m in last.items()) >= 4}
    for n in sorted(bad):
        if n - 2 in bad:
            continue
        a, b = seen.get(n - 2, {}), seen.get(n - 1, {})
        both = a.keys() & b.keys()
        if both and sum(abs(a[d] - b[d]) for d in both) / len(both) >= 6:
            bad.add(n - 1)
    return {n: laps[n] for n in laps if n not in bad}


def passes_between(laps: dict[int, dict]) -> dict[tuple[str, str], int]:
    """(passer, passed) -> count, for one race."""
    out: dict[tuple[str, str], int] = {}
    for n in sorted(laps):
        prev, cur = laps.get(n - 1), laps[n]
        if not prev or n < 2 or cur.get("sc") or prev.get("sc"):
            continue
        before = {c["d"]: c["pos"] for c in prev["cars"] if not c.get("out") and c.get("pos")}
        stopped = {c["d"] for c in cur["cars"] if c.get("pit")} | {c["d"] for c in laps.get(n + 1, {}).get("cars", []) if c.get("pit")}
        now = {c["d"]: c["pos"] for c in cur["cars"] if not c.get("out") and c.get("pos") and c["d"] in before and c["d"] not in stopped}
        ds = list(now)
        for i, x in enumerate(ds):
            for y in ds[i + 1:]:
                if (before[x] - before[y]) * (now[x] - now[y]) < 0:
                    k = (x, y) if now[x] < now[y] else (y, x)
                    out[k] = out.get(k, 0) + 1
    return out


def build(data: Path) -> dict:
    index = json.loads((data / "index.json").read_text())
    pairs: dict[str, dict] = {}
    names: dict[str, str] = {}
    for r in sorted(index["races"], key=lambda r: (r["year"], r["round"])):
        d = data / "races" / r["slug"]
        if not (d / "result.json").exists():
            continue
        res = json.loads((d / "result.json").read_text())["finish"]
        if (d / "meta.json").exists():
            for x in json.loads((d / "meta.json").read_text())["drivers"]:
                names[x["code"]] = x["name"]
        fin = {f["code"]: f["pos"] if finished(f.get("status")) else None for f in res}
        place = {f["code"]: f["pos"] for f in res}
        ps = passes_between(timed(race_laps(d))) if r.get("hasLaps") and d.exists() else {}
        codes = sorted(fin)
        for i, a in enumerate(codes):
            for b in codes[i + 1:]:
                p = pairs.setdefault(f"{a}-{b}", {"races": 0, "ahead": [0, 0], "passes": [0, 0], "last": [], "best": [None, None]})
                p["races"] += 1
                fa, fb = fin[a], fin[b]
                if fa is not None or fb is not None:
                    a_wins = fb is None or (fa is not None and fa < fb)
                    p["ahead"][0 if a_wins else 1] += 1
                    if fa is not None and fb is not None:
                        k, m = (0, fb - fa) if a_wins else (1, fa - fb)
                        if p["best"][k] is None or m >= p["best"][k][1]:
                            p["best"][k] = [r["slug"], m]
                p["passes"][0] += ps.get((a, b), 0)
                p["passes"][1] += ps.get((b, a), 0)
                p["last"].insert(0, [r["slug"], place[a], place[b], fa is None, fb is None])
                del p["last"][LAST:]
    keep = {k: v for k, v in pairs.items() if v["races"] >= MIN_RACES}
    races = {r["slug"]: [r["year"], r["race"].replace(" Grand Prix", ""), r.get("date")] for r in index["races"]}
    return {"pairs": keep, "names": {c: n for c, n in names.items() if any(c in k.split("-") for k in keep)}, "races": races}


def write(data: Path) -> int:
    r = build(data)
    (data / "rivals.json").write_text(json.dumps(r, ensure_ascii=False, separators=(",", ":")))
    return len(r["pairs"])


if __name__ == "__main__":
    print(write(Path(sys.argv[1])), "pairs")
