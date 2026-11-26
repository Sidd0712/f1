"""Port gate: does the live battle code reproduce the offline catch score and beat the trend line on the same pair-laps?

  python -m live.battle_gate --export site/public/data/races/2026-20 --model live/out/battle_hazard_to_r19.json
  python -m live.battle_gate --recording live/out/live_2026_21.txt --year 2026 --round 21 --race "Las Vegas Grand Prix" --laps 50
"""
import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import norm

from live.battles import Hazard, load_export, training_rows
from live.calls import Battles

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "public" / "data"


def engine_states(a):
    from live.engine import LiveRace, ReplaySource
    from live.serve import live_meta, prior_from_meta
    from live.stream import stream_laps

    with open(a.recording, "rb") as f:
        laps = stream_laps(f.read(), a.year, a.race)
    meta = live_meta(json.loads((DATA / "index.json").read_text(encoding="utf8")), a.year, a.round, a.race, a.laps)
    lr = LiveRace(a.year, a.race, a.laps, prior_from_meta(meta), DATA / "livemodels")
    for frame in ReplaySource(laps).frames():
        lr.update(frame)
    lr.finish()
    return {int(n): s for n, s in lr.states.items()}, dict(year=a.year, circuit=a.race)


def score(states, meta, hz):
    log = Path(tempfile.mkdtemp()) / "gate.jsonl"
    b = Battles(hz, log)
    for n in sorted(states):
        b.lap(states, n)
    calls = pd.DataFrame([json.loads(x) for x in log.read_text(encoding="utf8").splitlines()])
    calls = calls[calls.kind == "catch"].assign(C=lambda d: d.key.str.split("-").str[0], A=lambda d: d.key.str.split("-").str[1])
    T = pd.DataFrame(training_rows(states, meta, "gate"))
    T = T[T.Gap > 1].merge(calls[["lap", "C", "A", "raw"]].rename(columns={"lap": "Lap"}), on=["Lap", "C", "A"])
    T["off"] = hz.cum(T.to_dict("records"))[:, 2]
    T["trend"] = norm.cdf((3 * T.Trend - (T.Gap - 1)) / (3 * hz.cfg["trend_sd"]))
    br = lambda c: float(np.mean((T.Catch3 - T[c]) ** 2))
    e, o, t = br("raw"), br("off"), br("trend")
    ok = abs(e - o) <= 0.01 and e < t
    print(f"pairs {len(T)}  catch rate {T.Catch3.mean():.3f}  engine Brier {e:.4f}  offline {o:.4f}  trend (baseline) {t:.4f}  "
          f"gain vs trend {t - e:+.4f}  base-rate Brier {T.Catch3.var(ddof=0):.4f}  {'PASS' if ok else 'FAIL'}")
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--export")
    ap.add_argument("--recording")
    ap.add_argument("--year", type=int)
    ap.add_argument("--round", type=int)
    ap.add_argument("--race")
    ap.add_argument("--laps", type=int)
    ap.add_argument("--model", default=str(DATA / "livemodels" / "battle_hazard.json"))
    a = ap.parse_args()
    states, meta = load_export(a.export) if a.export else engine_states(a)
    raise SystemExit(0 if score(states, meta, Hazard.from_json(a.model)) else 1)


if __name__ == "__main__":
    main()
