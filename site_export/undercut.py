"""Pit duels: two cars running close, one stops first, the other later. Did the car behind get ahead?

    python -m site_export.undercut site/public/data

A duel starts when a car stops (its out-lap is lap n) with a rival within GAP seconds of it at the end of lap
n-1, and the rival stops later, on its own out-lap m within MAX_APART laps. The car that was behind is the
attacker: it tried the undercut if it stopped first and the overcut if it stopped second, and it worked if the
attacker was ahead at the end of lap m. Duels with a safety car between the stops are listed but not counted in
the rates, since the stop was then nearly free. Pairs where either car stopped twice in that window are skipped.

Writes undercut.json:
  races     {slug: [duel, ...]} for the Replay's Stops tab, which only shows duels settled by the lap on screen
  circuits  {circuit: {undercut: [worked, tries], overcut: [worked, tries], years: [...]}} for the Strategy Lab
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from site_export.pitloss import race_laps

GAP = 3.0
MAX_APART = 3


def duels(laps: dict[int, dict]) -> list[dict]:
    lead: dict[int, dict[str, float]] = {}
    pos: dict[int, dict[str, int]] = {}
    outs: dict[str, list[int]] = {}
    for n, st in laps.items():
        lead[n] = {c["d"]: c["lead"] for c in st["cars"] if not c.get("out") and c.get("lead") is not None and c.get("pos")}
        pos[n] = {c["d"]: c["pos"] for c in st["cars"] if not c.get("out") and c.get("pos")}
        for c in st["cars"]:
            if c.get("pit"):
                outs.setdefault(c["d"], []).append(n)
    sc = {n for n, st in laps.items() if st.get("sc")}
    out = []
    for a, a_outs in outs.items():
        for n in a_outs:
            before = lead.get(n - 1, {})
            if a not in before:
                continue
            for b, b_outs in outs.items():
                if b == a or b not in before or abs(before[a] - before[b]) > GAP:
                    continue
                later = [m for m in b_outs if n < m <= n + MAX_APART]
                if not later:
                    continue
                m = later[0]
                # a stopped again before b came in, or b stopped in the lap before a: not a clean duel
                if any(n < k <= m for k in a_outs) or any(n - 2 <= k <= n for k in b_outs):
                    continue
                after = pos.get(m, {})
                if a not in after or b not in after:
                    continue
                a_behind = before[a] > before[b]
                attacker, defender = (a, b) if a_behind else (b, a)
                gap_before = abs(before[a] - before[b])
                gap_after = lead[m][defender] - lead[m][attacker] if attacker in lead.get(m, {}) and defender in lead.get(m, {}) else None
                out.append({
                    "a": attacker, "d": defender, "how": "undercut" if attacker == a else "overcut",
                    "first": n, "second": m, "settled": m,
                    "before": round(gap_before, 1), "after": round(gap_after, 1) if gap_after is not None else None,
                    "worked": after[attacker] < after[defender],
                    "sc": any(k in sc for k in range(n - 1, m + 1)),
                })
    return sorted(out, key=lambda x: (x["settled"], x["first"]))


def build(data: Path) -> dict:
    index = json.loads((data / "index.json").read_text())
    races, circuits = {}, {}
    for r in index["races"]:
        d = data / "races" / r["slug"]
        if not r.get("hasLaps") or not d.exists():
            continue
        ds = duels(race_laps(d))
        if not ds:
            continue
        races[r["slug"]] = ds
        c = circuits.setdefault(r["circuit"], {"undercut": [0, 0], "overcut": [0, 0], "years": []})
        for x in ds:
            if x["sc"]:
                continue
            c[x["how"]][0] += int(x["worked"])
            c[x["how"]][1] += 1
        if r["year"] not in c["years"]:
            c["years"].append(r["year"])
    return {"races": races, "circuits": circuits}


def write(data: Path) -> int:
    u = build(data)
    (data / "undercut.json").write_text(json.dumps(u, separators=(",", ":")))
    return sum(len(v) for v in u["races"].values())


if __name__ == "__main__":
    print(write(Path(sys.argv[1])), "pit duels")
