"""Time lost to a pit stop at each circuit, measured from the race laps the site already has.

A stop costs the in-lap plus the out-lap against the driver's own pace on the laps around it.
We measure it in gap to the leader, so only stops where the leader ran a normal lap
on both of those laps count, and laps under a safety car are kept apart: a stop under
a safety car is much cheaper (gaps under it are too bunched to measure, so the site takes SC_SHARE of
the green-flag cost). It also checks the site's rejoin call against every real stop.

    python -m site_export.pitloss site/public/data site/src/pitloss.json
"""
from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path


def race_laps(race_dir: Path) -> dict[int, dict]:
    laps: dict[int, dict] = {}
    for f in sorted(race_dir.glob("laps-*.json")):
        laps.update({int(k): v for k, v in json.loads(f.read_text())["laps"].items()})
    return laps


def stop_losses(laps: dict[int, dict]) -> tuple[list[float], list[float]]:
    """(green, safety car) losses in seconds for every clean stop in one race."""
    lead: dict[str, dict[int, float]] = {}
    pit: dict[str, set[int]] = {}
    leader: dict[int, str] = {}
    for n, st in laps.items():
        for c in st["cars"]:
            if c.get("lead") is not None and not c.get("out"):
                lead.setdefault(c["d"], {})[n] = c["lead"]
            if c.get("pit"):
                pit.setdefault(c["d"], set()).add(n)
            if c.get("pos") == 1:
                leader[n] = c["d"]
    sc = {n for n, st in laps.items() if st.get("sc")}
    green, yellow = [], []
    for d, outs in pit.items():
        g = lead.get(d, {})
        busy = outs | {n - 1 for n in outs} | {n + 1 for n in outs}
        for n in sorted(outs):
            if n < 3 or n - 2 not in g or n not in g:
                continue
            # the leader must not be stopping on these laps, or the gap jumps for them
            if any(leader.get(k) in pit and k in pit[leader[k]] or (leader.get(k) in pit and k + 1 in pit[leader[k]]) for k in (n - 1, n)):
                continue
            base = [g[k] - g[k - 1] for k in range(n - 8, n + 9) if k not in busy and k - 1 in g and k in g and k not in sc and k - 1 not in sc and k - 1 not in busy]
            if len(base) < 4:
                continue
            loss = (g[n] - g[n - 2]) - 2 * statistics.median(base)
            if not 5 < loss < 60:
                continue  # a problem stop or a drive-through, not a normal stop
            (yellow if (n in sc or n - 1 in sc) else green).append(loss)
    return green, yellow


SC_SHARE = 0.55  # keep in step with site/src/replay/pitnow.ts


def check_race(laps: dict[int, dict], loss: float) -> list[tuple[bool, int]]:
    """For every real stop: (under a safety car, places the rejoin call was out by).

    The call uses the gaps at the end of the in-lap, as the site does; the answer is the place at the end of
    the out-lap among the cars that didn't stop on that lap too."""
    rows = []
    for n in sorted(laps):
        if n < 3 or n - 1 not in laps:
            continue
        prev = laps[n - 1]
        run = [c for c in prev["cars"] if not c.get("out") and c.get("pos") and c.get("lead") is not None]
        stoppers = {c["d"] for c in laps[n]["cars"] if c.get("pit")}
        cur = {c["d"]: c for c in laps[n]["cars"] if not c.get("out") and c.get("pos")}
        sc = bool(prev.get("sc") or laps[n].get("sc"))
        for c in laps[n]["cars"]:
            me = next((x for x in run if x["d"] == c["d"]), None)
            if not c.get("pit") or c["d"] not in cur or me is None:
                continue
            lead = me["lead"] + loss * (SC_SHARE if sc else 1)
            others = [x for x in run if x["d"] != c["d"] and x["d"] not in stoppers and x["d"] in cur]
            called = sum(1 for x in others if x["lead"] < lead) + 1
            real = sum(1 for x in others if cur[x["d"]]["pos"] < c["pos"]) + 1
            rows.append((sc, abs(called - real)))
    return rows


def build(data: Path) -> dict:
    index = json.loads((data / "index.json").read_text())
    by: dict[str, dict[str, list]] = {}
    for r in index["races"]:
        d = data / "races" / r["slug"]
        if not r.get("hasLaps") or not d.exists():
            continue
        green, _ = stop_losses(race_laps(d))
        b = by.setdefault(r["circuit"], {"green": [], "races": []})
        b["green"] += green
        if green:
            b["races"].append(r["year"])
    allg = [x for b in by.values() for x in b["green"]]
    out = {"default": round(statistics.median(allg), 1) if allg else 22.0, "circuits": {}}
    for circ, b in by.items():
        if len(b["green"]) < 6:
            continue
        g = statistics.median(b["green"])
        e = {"loss": round(g, 1), "n": len(b["green"]), "years": sorted(set(b["races"]))}
        out["circuits"][circ] = e
    # how often the rejoin call lands on the real place, every stop we have laps for
    checks = {"green": [], "sc": []}
    for r in index["races"]:
        d = data / "races" / r["slug"]
        if not r.get("hasLaps") or not d.exists():
            continue
        loss = out["circuits"].get(r["circuit"], {}).get("loss", out["default"])
        for sc, off in check_race(race_laps(d), loss):
            checks["sc" if sc else "green"].append(off)
    out["check"] = {k: {"stops": len(v), "exact": round(sum(x == 0 for x in v) / len(v), 3), "within1": round(sum(x <= 1 for x in v) / len(v), 3)} for k, v in checks.items() if v}
    return out


if __name__ == "__main__":
    res = build(Path(sys.argv[1]))
    Path(sys.argv[2]).write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps(res, ensure_ascii=False)[:3000])
