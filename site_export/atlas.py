"""Circuit guides, driver craft and season points races, from the race files the export writes.

    python -m site_export.atlas site/public/data [--missing]

circuits.json   per circuit, over every race there: who won and from which grid slot, on-track passes, safety cars,
                lead changes, and what each grid slot usually turns into
craft.json      per season and driver: places won on lap 1, on-track passes made and lost, laps led, places made up
                by the flag and the best comeback
seasons.json    per season: every driver's finish and points at each Grand Prix (no sprints), for the points race, and
                what each retirement cost: the points a car in that place at that stage of a race usually ends up with
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path
from statistics import median

from site_export.pitloss import race_laps
from site_export.rivals import finished, passes_between, timed

SLOTS = 20
STAGES = 10   # a race cut into tenths, for what a running position is worth
NOT_RETIRED = ("Disqualified", "Did not start", "Did not qualify", "Withdrew", "Not classified")


def order_at(lap: dict | None) -> dict[str, int]:
    return {c["d"]: c["pos"] for c in (lap or {}).get("cars", []) if not c.get("out") and c.get("pos")}


def leaders(laps: dict[int, dict]) -> dict[int, str]:
    out = {}
    for n in sorted(laps):
        if n >= 1:
            first = next((d for d, p in order_at(laps[n]).items() if p == 1), None)
            if first:
                out[n] = first
    return out


def race_facts(grid: list[str], laps: dict[int, dict], finish: list[dict]) -> dict:
    """One race boiled down to what the circuit guide and the driver tables need."""
    slot = {d: i + 1 for i, d in enumerate(grid)}
    lap1 = order_at(laps.get(1))
    # places on lap 1 are counted among the cars that came round, so someone else's crash isn't your good start
    ran = sorted((d for d in lap1 if d in slot), key=slot.get)
    now = sorted(ran, key=lap1.get)
    start = {d: ran.index(d) - now.index(d) for d in ran}
    passes = passes_between(laps)
    made, lost = Counter(), Counter()
    for (a, b), n in passes.items():
        made[a] += n
        lost[b] += n
    lead = leaders(laps)
    seq = [lead[n] for n in sorted(lead)]
    end = {f["code"]: f["pos"] for f in finish if f.get("pos") and finished(f.get("status"))}
    return dict(slot=slot, start=start, made=made, lost=lost, led=Counter(seq), end=end, passes=sum(passes.values()),
                changes=sum(a != b for a, b in zip(seq, seq[1:])), sc=any(st.get("sc") for st in laps.values()))


def retired(status: str | None) -> bool:
    """Started and stopped before the flag."""
    return not finished(status) and status not in NOT_RETIRED


def running(laps: dict[int, dict], length: int) -> dict[str, list[tuple[int, int]]]:
    """driver -> (stage of the race, position) on every lap they completed, the grid counting as lap 0."""
    out: dict[str, list[tuple[int, int]]] = {}
    for n in sorted(laps):
        for d, p in order_at(laps[n]).items():
            out.setdefault(d, []).append((min(STAGES - 1, STAGES * n // max(length, 1)), p))
    return out


def circuit_guide(rows: list[tuple[dict, dict]]) -> dict:
    """rows: (index entry, race facts) for every race at one circuit."""
    races, slots = [], {n: [] for n in range(1, SLOTS + 1)}
    for r, f in sorted(rows, key=lambda x: (x[0]["year"], x[0]["round"]), reverse=True):
        win = next((d for d, p in f["end"].items() if p == 1), None)
        races.append(dict(slug=r["slug"], winner=win, grid=f["slot"].get(win), passes=f["passes"], changes=f["changes"], sc=f["sc"]))
        for d, s in f["slot"].items():
            if s in slots:
                slots[s].append(f["end"].get(d))
    return dict(races=races, passes=median(r["passes"] for r in races),
                # [starts, podiums, points finishes, median finish of those who made the flag]
                slots=[[len(v), sum(p is not None and p <= 3 for p in v), sum(p is not None and p <= 10 for p in v),
                        median([p for p in v if p is not None]) if any(p is not None for p in v) else None] for v in slots.values()])


def build(data: Path) -> tuple[dict, dict, dict]:
    index = json.loads((data / "index.json").read_text(encoding="utf8"))
    circuits: dict[str, list] = {}
    craft: dict[str, dict] = {}
    seasons: dict[str, dict] = {}
    worth: dict[tuple[int, int], list[float]] = {}   # (stage, position) -> points scored by the cars that finished from there
    outs: list[tuple[dict, int, int, int, float]] = []
    for r in sorted(index["races"], key=lambda r: (r["year"], r["round"])):
        d = data / "races" / r["slug"]
        if not r.get("hasLaps") or not (d / "result.json").exists() or not (d / "meta.json").exists():
            continue
        meta = json.loads((d / "meta.json").read_text(encoding="utf8"))
        finish = json.loads((d / "result.json").read_text(encoding="utf8"))["finish"]
        y = str(r["year"])
        s = seasons.setdefault(y, {"races": [], "drivers": {}})
        for x in meta["drivers"]:
            row = s["drivers"].setdefault(x["code"], {"pos": [], "pts": []})
            row.update(name=x["name"], team=x["team"], color=x["color"])
        n = len(s["races"])
        s["races"].append([r["slug"], r["race"].replace(" Grand Prix", "")])
        for f in finish:
            row = s["drivers"].setdefault(f["code"], {"pos": [], "pts": [], "name": f["code"], "team": "", "color": "#888888"})
            row["pos"] += [None] * (n - len(row["pos"])) + [f["pos"] if finished(f.get("status")) or f.get("points") else None]
            row["pts"] += [0] * (n - len(row["pts"])) + [f.get("points") or 0]

        laps = timed(race_laps(d))
        been = running(laps, meta.get("laps") or max(laps, default=1))
        for f in finish:
            if f["code"] not in been:
                continue
            if finished(f.get("status")):
                for at in been[f["code"]]:
                    w = worth.setdefault(at, [0.0, 0])
                    w[0] += f.get("points") or 0
                    w[1] += 1
            elif retired(f.get("status")):
                outs.append((s["drivers"][f["code"]], n, *been[f["code"]][-1], f.get("points") or 0))
        facts = race_facts(meta["grid"], laps, finish)
        circuits.setdefault(r["circuit"], []).append((r, facts))
        names = {x["code"]: x["name"] for x in meta["drivers"]}
        for c in facts["slot"]:
            k = craft.setdefault(y, {}).setdefault(c, dict(name=names.get(c, c), races=0, starts=0, start=0, made=0, lost=0, led=0, finishes=0, gained=0, best=None))
            k["races"] += 1
            if c in facts["start"]:
                k["starts"] += 1
                k["start"] += facts["start"][c]
            k["made"] += facts["made"][c]
            k["lost"] += facts["lost"][c]
            k["led"] += facts["led"][c]
            if c in facts["end"]:
                up = facts["slot"][c] - facts["end"][c]
                k["finishes"] += 1
                k["gained"] += up
                if up > 0 and (k["best"] is None or up > k["best"][1] - k["best"][2]):
                    k["best"] = [r["slug"], facts["slot"][c], facts["end"][c]]
    for s in seasons.values():
        n = len(s["races"])
        for row in s["drivers"].values():
            row["pos"] += [None] * (n - len(row["pos"]))
            row["pts"] += [0] * (n - len(row["pts"]))
    for row, n, stage, place, got in outs:
        total, k = worth.get((stage, place), (0.0, 0))
        back = round(total / k - got, 1) if k else 0
        if back > 0:
            row.setdefault("back", [0] * len(row["pts"]))[n] = back
    return {c: circuit_guide(rows) for c, rows in circuits.items()}, craft, seasons


FILES = ("circuits.json", "craft.json", "seasons.json")


def write(data: Path) -> int:
    parts = build(data)
    for name, obj in zip(FILES, parts):
        (data / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    return len(parts[0])


def current(data: Path) -> bool:
    """Every file is there, and written by a version that knows what retirements cost."""
    if not all((data / f).exists() for f in FILES):
        return False
    seasons = json.loads((data / "seasons.json").read_text(encoding="utf8"))
    return any("back" in d for s in seasons.values() for d in s["drivers"].values())


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    if "--missing" in sys.argv and current(folder):
        print("circuit, craft and season files already exported; leaving them")
    else:
        print(write(folder), "circuits")
