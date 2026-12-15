"""Write the small stand-in live models in live/testdata/livemodels/ that the engine tests load.

The real models live in site/public/data/livemodels/, which is gitignored and comes from Databricks,
so the tests use these instead. They are fitted on random data: they have the right shape, not real skill.
  python -m live.testdata.make_livemodels
"""
import json
from pathlib import Path

import numpy as np

from live import features as lf
from live.battles import FE

OUT = Path(__file__).resolve().parent / "livemodels"


def main():
    from xgboost import XGBClassifier

    OUT.mkdir(exist_ok=True)
    rng = np.random.default_rng(0)
    X = rng.normal(size=(200, len(lf.EARLY)))
    y = (X[:, 0] - 0.5 * X[:, 1] + rng.normal(scale=0.5, size=len(X)) > 0).astype(int)
    m = XGBClassifier(n_estimators=4, max_depth=2, random_state=0).fit(X, y)
    m.get_booster().feature_names = None
    m.save_model(OUT / "podium_xgb.json")

    win = dict(coef=[1.0, -1.0, -0.5, -0.05, -0.02, 0.1, 0.1, -0.1, -0.1, 0.0], intercept=0.0)
    (OUT / "win_logit.json").write_text(json.dumps(win, indent=1))

    running = {f"{r},{b}": round(max(0.95 - 0.2 * (r - 1), 0.01) if b >= 5 else max(0.6 - 0.1 * (r - 1), 0.02), 3)
               for r in range(1, 21) for b in range(10)}
    (OUT / "running.json").write_text(json.dumps(running, indent=1))

    # catch hazard leans on a small gap; the high intercept makes the toy race's 2nd-place car a sure catch
    width = len(FE) + 4 + 3
    part = lambda b: dict(mean=[0.0] * width, scale=[1.0] * width, coef=[-1.0] + [0.0] * (width - 1), intercept=b)
    hz = dict(features=FE, median={f: 0.0 for f in FE}, clip=5, catch=part(2.0), pass_shadow=part(0.0),
              pass_lookup={"0,0": 0.3, "0,1": 0.5, "1,0": 0.2, "1,1": 0.4}, trend_sd=0.5)
    (OUT / "battle_hazard.json").write_text(json.dumps(hz, indent=1))


if __name__ == "__main__":
    main()
