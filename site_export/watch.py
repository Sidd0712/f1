"""How watchable each race was, without giving the result away.

Built from the race laps the export already writes, so it runs after them:

    python -m site_export.watch site/public/data

Each race gets three parts, each ranked against every race on the site (0..1):
  passing  on-track passes (one car ahead of another at the end of a lap that was behind it at the end of the
           lap before, with neither car stopping and no safety car on either lap), plus the biggest climb
           from the grid by anyone, so a comeback drive counts
  fight    how much the win was in play: how far our live win chances swung over the race, how many times
           the lead changed hands, and how close the first two finished
  chaos    safety cars and virtual safety cars
and a score out of 10 that leans on passing and the fight for the win. Nothing in it says who won.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

from site_export.pitloss import race_laps

WEIGHTS = {"passing": 0.4, "fight": 0.45, "chaos": 0.15}


def race_facts(laps: dict[int, dict], grid: list[str] | None = None) -> dict | None:
    nums = sorted(laps)
    if len(nums) < 10:
        return None
    passes = 0
    lead_changes = 0
    leaders = set()
    swing = 0.0
    live_laps = 0
    prev_win: dict[str, float] = {}
    periods = 0
    for i, n in enumerate(nums):
        st = laps[n]
        cars = [c for c in st["cars"] if not c.get("out") and c.get("pos")]
        if st.get("sc") and not laps.get(n - 1, {}).get("sc"):
            periods += 1
        lead = next((c["d"] for c in cars if c["pos"] == 1), None)
        if lead:
            leaders.add(lead)
        if st.get("live"):
            live_laps += 1
            win = {x["d"]: x["win"] for x in st["live"]}
            if prev_win:
                swing += sum(abs(win.get(d, 0.0) - prev_win.get(d, 0.0)) for d in set(win) | set(prev_win)) / 2
            prev_win = win
        if i == 0 or n < 2 or n - 1 not in laps:
            continue
        prev = laps[n - 1]
        pl = next((c["d"] for c in prev["cars"] if c.get("pos") == 1 and not c.get("out")), None)
        if lead and pl and lead != pl:
            lead_changes += 1
        if st.get("sc") or prev.get("sc"):
            continue
        before = {c["d"]: c["pos"] for c in prev["cars"] if not c.get("out") and c.get("pos")}
        stopped = {c["d"] for c in st["cars"] if c.get("pit")} | {c["d"] for c in laps.get(n + 1, {}).get("cars", []) if c.get("pit")}
        now = {c["d"]: c["pos"] for c in cars if c["d"] in before and c["d"] not in stopped}
        ds = list(now)
        for a in range(len(ds)):
            for b in range(a + 1, len(ds)):
                x, y = ds[a], ds[b]
                if (before[x] - before[y]) * (now[x] - now[y]) < 0:
                    passes += 1
    last = laps[nums[-1]]
    second = next((c for c in last["cars"] if c.get("pos") == 2 and not c.get("out")), None)
    finish_gap = second.get("lead") if second else None
    # the biggest climb from the grid by anyone still running: a comeback drive, whoever it was
    end = {c["d"]: c["pos"] for c in last["cars"] if not c.get("out") and c.get("pos")}
    climb = max((grid.index(d) + 1 - p for d, p in end.items() if grid and d in grid), default=0)
    return {
        "laps": len(nums), "passes": passes, "leadChanges": lead_changes, "leaders": len(leaders),
        "swing": round(swing, 3) if live_laps > 5 else None, "periods": periods,
        "finishGap": round(finish_gap, 1) if finish_gap is not None else None, "climb": climb,
    }


def _rank(values: dict[str, float]) -> dict[str, float]:
    """Share of races each one beats (ties split), 0..1."""
    xs = sorted(values.values())
    out = {}
    for k, v in values.items():
        lo = sum(1 for x in xs if x < v)
        eq = sum(1 for x in xs if x == v)
        out[k] = (lo + (eq - 1) / 2) / max(len(xs) - 1, 1)
    return out


def score(facts: dict[str, dict]) -> dict[str, dict]:
    ks = list(facts)
    passing = _rank({k: facts[k]["passes"] / facts[k]["laps"] for k in ks})
    # the fight: how far the live win chances swung, lead changes, and a close finish (log so 0.3 s vs 3 s matters more than 30 s vs 33 s)
    swing = _rank({k: facts[k]["swing"] if facts[k]["swing"] is not None else -1 for k in ks})
    changes = _rank({k: facts[k]["leadChanges"] for k in ks})
    close = _rank({k: -math.log(0.2 + (facts[k]["finishGap"] if facts[k]["finishGap"] is not None else 30.0)) for k in ks})
    fight = _rank({k: (swing[k] if facts[k]["swing"] is not None else 0.5) + changes[k] + close[k] for k in ks})
    chaos = _rank({k: facts[k]["periods"] for k in ks})
    climb = _rank({k: facts[k]["climb"] for k in ks})
    passing = _rank({k: passing[k] + climb[k] for k in ks})
    total = _rank({k: WEIGHTS["passing"] * passing[k] + WEIGHTS["fight"] * fight[k] + WEIGHTS["chaos"] * chaos[k] for k in ks})
    return {
        k: {
            "score": round(1 + 9 * total[k], 1),
            "passing": round(passing[k], 2), "fight": round(fight[k], 2), "chaos": round(chaos[k], 2),
            "passes": facts[k]["passes"], "periods": facts[k]["periods"],
        }
        for k in ks
    }


def build(data: Path) -> dict:
    index = json.loads((data / "index.json").read_text())
    facts = {}
    for r in index["races"]:
        d = data / "races" / r["slug"]
        if r.get("hasLaps") and d.exists():
            meta = json.loads((d / "meta.json").read_text()) if (d / "meta.json").exists() else {}
            f = race_facts(race_laps(d), meta.get("grid"))
            if f:
                facts[r["slug"]] = f
    return {"races": score(facts)} if facts else {}


def write(data: Path) -> int:
    w = build(data)
    if w:
        (data / "watch.json").write_text(json.dumps(w, separators=(",", ":")))
    return len(w.get("races", {}))


if __name__ == "__main__":
    print(write(Path(sys.argv[1])), "races rated")
