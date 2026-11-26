"""Fit the battle models on the site replay exports and write battle_hazard.json.

  python -m live.battle_fit --data site/public/data/races --until 2026-20 --out site/public/data/livemodels/battle_hazard.json
"""
import argparse
import glob
import json
import os

import numpy as np
import pandas as pd

from live.battles import FE, fit_hazard, load_export, training_rows


def rows_until(data, until):
    rows = []
    for d in sorted(glob.glob(os.path.join(data, "*"))):
        slug = os.path.basename(d)
        if slug <= until and os.path.exists(os.path.join(d, "meta.json")):
            laps, meta = load_export(d)
            rows += training_rows(laps, meta, slug)
    return pd.DataFrame(rows)


def fit(D):
    med = D[FE].median()
    X = lambda df: df[FE].fillna(med).clip(-5, 5).values
    cat, fight = D[D.Gap > 1], D[D.Gap <= 1]
    new = fight[fight.Year == 2026]
    cell = np.where(new.Gap <= 0.5, 0, 1).astype(str), (new.Close2 > 0.2).astype(int).astype(str)
    lookup = new.Pass5.groupby(pd.Series(cell[0], index=new.index) + "," + cell[1]).mean().round(4).to_dict()
    return {"features": FE, "median": {f: float(med[f]) for f in FE}, "clip": 5,
            "catch": fit_hazard(X(cat), cat.CatchLap.values), "pass_shadow": fit_hazard(X(fight), fight.PassLap.values),
            "pass_lookup": lookup, "trend_sd": float((cat.Rate3 - cat.Trend).std()), "trained_until": D.Race.max(),
            "rows": {"catch": len(cat), "pass": len(fight), "pass_2026": len(new)}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="site/public/data/races")
    ap.add_argument("--until", required=True, help="last race slug included, e.g. 2026-20")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    D = rows_until(a.data, a.until)
    m = fit(D)
    with open(a.out, "w", encoding="utf8") as f:
        json.dump(m, f)
    print(len(D), "pairs;", m["rows"], "lookup", m["pass_lookup"])


if __name__ == "__main__":
    main()
