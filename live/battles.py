"""Battle pair features and labels, shared by the fit script, the live engine and the port gate."""
import glob
import json
import os

import numpy as np

H = 5
HARD = {"S": 0, "M": 1, "H": 2}
FE = ["Gap", "Close2", "Trend", "Pace3", "Wear", "AgeD", "CmpD"]


def _by(states, n):
    return {c["d"]: c for c in states[n]["cars"]}


def _bad(x):
    return x is None or x.get("pit") or x.get("out") or x.get("lead") is None or x.get("cmp") not in HARD


def _gaps(states, laps, c, a):
    # gap per lap, None if any lap is missing, under SC, or not a clean dry lap for either car
    out = []
    for k in laps:
        if k not in states or states[k].get("sc"):
            return None
        by = _by(states, k)
        x, y = by.get(c), by.get(a)
        if _bad(x) or _bad(y):
            return None
        out.append(x["lead"] - y["lead"])
    return out


def pair_history(states, n, c, a, back=4):
    return _gaps(states, range(n - back, n + 1), c, a)


def pairs_at(states, n):
    if n < 6 or n not in states:
        return []
    order = sorted([c for c in states[n]["cars"] if c.get("pos") and not c.get("out")], key=lambda c: c["pos"])
    rows = []
    for i in range(1, len(order)):
        c, a = order[i], order[i - 1]
        past = pair_history(states, n, c["d"], a["d"])
        if past is None:
            continue
        g = past[-1]
        if not (0 < g <= 4):
            continue
        dg = np.diff(past)
        six = _gaps(states, range(n - 5, n + 1), c["d"], a["d"]) or past
        rows.append(dict(C=c["d"], A=a["d"], PC=c["pos"], PA=a["pos"], Gap=g, hist6=[float(v) for v in six],
                         Close2=past[-3] - g, Trend=-np.polyfit(range(5), past, 1)[0], Pace3=(past[-4] - g) / 3,
                         Wear=-np.polyfit(range(4), dg, 1)[0],
                         AgeD=a["age"] - c["age"] if a.get("age") is not None and c.get("age") is not None else np.nan,
                         CmpD=HARD[c["cmp"]] - HARD[a["cmp"]], cmps=[c["cmp"], a["cmp"]], ages=[c.get("age"), a.get("age")]))
    return rows


def outcome(states, n, c, a, H):
    fut = _gaps(states, range(n + 1, n + H + 1), c, a)
    if fut is None:
        return None
    hit = [k + 1 for k, g in enumerate(fut) if g <= 1.0]
    ps = [k + 1 for k, g in enumerate(fut) if g < 0]
    return {"catch_lap": hit[0] if hit else 0, "pass_lap": ps[0] if ps else 0}


def training_rows(states, meta, slug):
    rows = []
    for n in sorted(states):
        for r in pairs_at(states, n):
            o = outcome(states, n, r["C"], r["A"], H)
            if o is None:
                continue
            cl, pl = o["catch_lap"], o["pass_lap"]
            rows.append(dict({k: r[k] for k in ["C", "A"] + FE}, Year=meta["year"], Race=slug, Circuit=meta["circuit"], Lap=n,
                             Rate3=(r["Gap"] - _gaps(states, [n + 3], r["C"], r["A"])[0]) / 3, CatchLap=cl, PassLap=pl,
                             Catch3=int(0 < cl <= 3), Pass5=int(pl > 0)))
    return rows


def load_export(dirpath):
    laps = {}
    for f in sorted(glob.glob(os.path.join(str(dirpath), "laps-*.json"))):
        if "final" not in f:
            laps.update(json.load(open(f))["laps"])
    return {int(k): v for k, v in laps.items()}, json.load(open(os.path.join(str(dirpath), "meta.json")))


def design(x, k):
    return np.hstack([x, np.stack([(k == j).astype(float) for j in range(2, 6)], 1), x[:, :3] * k[:, None]])


def fit_hazard(X, lap, H=5):
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    xs, ks, ys = [], [], []
    for k in range(1, H + 1):
        risk = (lap == 0) | (lap >= k)
        xs.append(X[risk]); ks.append(np.full(risk.sum(), k)); ys.append((lap[risk] == k).astype(int))
    m = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=3000)).fit(design(np.vstack(xs), np.concatenate(ks)), np.concatenate(ys))
    sc, lr = m[0], m[1]
    return {"mean": sc.mean_.tolist(), "scale": sc.scale_.tolist(), "coef": lr.coef_[0].tolist(), "intercept": float(lr.intercept_[0])}


def headline_lap(cum):
    if cum[-1] < 0.5:
        return None
    return next(k + 1 for k, p in enumerate(cum) if p >= 0.5)


class Hazard:
    def __init__(self, cfg):
        self.cfg = cfg
        self.med = np.array([cfg["median"][f] for f in cfg["features"]])

    @classmethod
    def from_json(cls, path):
        return cls(json.loads(open(path, encoding="utf8").read()))

    def _x(self, rows):
        x = np.array([[r[f] for f in self.cfg["features"]] for r in rows], dtype=float)
        x = np.where(np.isnan(x), self.med, x)
        return np.clip(x, -self.cfg["clip"], self.cfg["clip"])

    def cum(self, rows, part="catch"):
        m, x = self.cfg[part], self._x(rows)
        h = []
        for k in range(1, H + 1):
            z = (design(x, np.full(len(x), k)) - np.array(m["mean"])) / np.array(m["scale"])
            h.append(1 / (1 + np.exp(-(z @ np.array(m["coef"]) + m["intercept"]))))
        return 1 - np.cumprod(1 - np.stack(h, 1), 1)

    def pass_p(self, row):
        band = 0 if row["Gap"] <= 0.5 else 1
        return self.cfg["pass_lookup"][f"{band},{int(row['Close2'] > 0.2)}"]

    def pass_shadow(self, row):
        return float(self.cum([row], "pass_shadow")[0, -1])
