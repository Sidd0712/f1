"""Tyre wear model: how much lap time each compound loses as it ages, per circuit, with the fuel effect taken out.

The problem with reading wear off a single stint is that tyre age and fuel load move together: every lap the tyre is
one lap older and the car one lap lighter, so a straight line through a stint's lap times mixes the two. Pit stops
break that link. A driver's second stint starts on fresh tyres with a lighter car, so across the stints of one race
the race lap (fuel burned, rubber laid down) and the tyre age are no longer the same number, and both can be fitted.

Model, on green-flag racing laps of dry races:

    lap time = driver-race level + fuel * race lap + offset[c] + wear1[c] * age + wear2[c] * age^2

The driver-race level soaks up car, driver and conditions on the day, so only changes within one driver's race are
used: nothing about the result or the rest of the race goes in. Each circuit gets its own coefficients, pulled toward
the all-circuit fit in proportion to how little data it has (a ridge prior worth PRIOR_LAPS laps of the global fit).

Checked walk-forward (fit on earlier seasons, test on the next one) on the question a strategist asks: from a driver's
last ANCHOR green laps before a stop, what will their laps on the next set of tyres be? The baselines are "no change"
and what the export showed before (a straight line through each stint, a textbook fuel figure, no gap between
compounds). The model ships only if its average miss beats the best baseline with a race-clustered bootstrap 95%
interval below zero; otherwise the export keeps the old numbers. A second check, the rest of a stint from its first
laps, is reported alongside but does not decide.
"""

import numpy as np
import pandas as pd

DRY = ["S", "M", "H"]
ANCHOR = 3  # green laps that open a test stint and are given to every method
MIN_STINT = 6  # green laps a stint needs to be used at all
FUEL_GAIN = 0.035  # the textbook figure the old method added back; kept for the baseline
PRIOR_LAPS = 500.0  # weight of the all-circuit fit, in laps, when fitting one circuit
AGES = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]


def letter(c):
    c = str(c).upper()
    return {"SOFT": "S", "MEDIUM": "M", "HARD": "H", "INTERMEDIATE": "I", "WET": "W"}.get(c, c[:1] if c[:1] in "SMHIW" else None)


def racing_laps(state):
    """Green-flag, dry, representative laps with a stint id. Leaves out lap 1, in- and out-laps, safety car and VSC laps
    and the lap after them, wet races, and slow laps (traffic, mistakes) more than 1.5 s off the stint's median."""
    need = {"Year", "Race", "Circuit", "Driver", "LapNumber", "Compound", "TyreLife", "HasPit", "LapTime"}
    if state is None or state.empty or not need <= set(state.columns):
        return pd.DataFrame()
    d = state[state["LapNumber"] >= 1].sort_values(["Year", "Race", "Driver", "LapNumber"]).copy()
    d["C"] = d["Compound"].map(letter)
    wet = d.groupby(["Year", "Race"])["C"].transform(lambda c: c.isin(["I", "W"]).mean() > 0.05)
    d = d[~wet]
    key = ["Year", "Race", "Driver"]
    flag = d["SC"].fillna(False).astype(bool) if "SC" in d else pd.Series(False, index=d.index)
    if "VSC" in d:
        flag |= d["VSC"].fillna(False).astype(bool)
    d["Flag"] = flag
    pit = d["HasPit"].fillna(0).astype(float) > 0
    d["Pit"] = pit
    by = d.groupby(key)
    ok = (
        (d["LapNumber"] > 1)
        & ~pit
        & ~by["Pit"].shift(-1, fill_value=False).astype(bool)  # in-lap
        & ~d["Flag"]
        & ~by["Flag"].shift(1, fill_value=False).astype(bool)  # restart lap
        & d["LapTime"].between(40, 200)
        & d["C"].isin(DRY)
        & d["TyreLife"].notna()
    )
    # a new stint starts at a pit stop, when tyre age drops or the compound changes
    new = pit | (by["TyreLife"].diff().fillna(-1) < 0) | (d["C"] != by["C"].shift())
    d["Stint"] = new.astype(int).cumsum()
    d = d[ok].copy()
    # laps far off the race's pace (a slow puncture lap, a drive-through) are not tyre wear
    d = d[d["LapTime"] < 1.07 * d.groupby(["Year", "Race"])["LapTime"].transform("median")]
    d = d[d["LapTime"] < d.groupby("Stint")["LapTime"].transform("median") + 1.5]
    d = d[d.groupby("Stint")["LapTime"].transform("size") >= MIN_STINT]
    d["Age"] = d["TyreLife"].astype(float)
    d["DR"] = d.groupby(["Year", "Race", "Driver"]).ngroup()
    return d.reset_index(drop=True)


# ---------- the model ----------

COLS = ["fuel"] + [f"off_{c}" for c in DRY[1:]] + [f"w1_{c}" for c in DRY] + [f"w2_{c}" for c in DRY]


def _design(d):
    X = np.zeros((len(d), len(COLS)))
    X[:, 0] = d["LapNumber"].to_numpy(float)
    age = d["Age"].to_numpy(float)
    c = d["C"].to_numpy()
    for i, k in enumerate(DRY[1:]):
        X[:, 1 + i] = c == k
    for i, k in enumerate(DRY):
        m = c == k
        X[:, 3 + i] = np.where(m, age, 0.0)
        X[:, 6 + i] = np.where(m, age * age / 100.0, 0.0)  # per 100 laps^2, so the scales are alike
    return X


def _within(d):
    """Design and target with each driver-race's mean taken out (its fixed effect)."""
    X, y = _design(d), d["LapTime"].to_numpy(float)
    g = d["DR"].to_numpy()
    cnt = np.bincount(g)
    Xm = np.stack([np.bincount(g, X[:, j]) / cnt for j in range(X.shape[1])], 1)
    ym = np.bincount(g, y) / cnt
    return X - Xm[g], y - ym[g]


def _solve(X, y, prior=None, weight=0.0, scale=None, ridge=1e-3):
    """Least squares; with a prior, pulled toward it as if `weight` extra laps (typical of `scale`) agreed with it."""
    A = X.T @ X
    b = X.T @ y
    if scale is None:
        scale = np.diag(A) / max(len(y), 1)
    if prior is not None and weight > 0:
        P = weight * np.diag(np.maximum(scale, 1e-9))
        A, b = A + P, b + P @ prior
    A = A + ridge * np.diag(np.maximum(scale, 1e-9))  # a whisker of ridge so a compound never used here can't break the solve
    return np.linalg.solve(A, b)


def fit(d, weight=PRIOR_LAPS):
    """{'global': beta, 'circuits': {circ: beta}, 'n': {circ: (laps, stints, races)}} from racing_laps() output."""
    if d.empty:
        return None
    X, y = _within(d)
    beta_g = _solve(X, y)
    scale_g = (X * X).mean(0)
    out, n = {}, {}
    circ = d["Circuit"].to_numpy()
    for c in pd.unique(circ):
        m = circ == c
        # the circuit's own within-driver-race data (the demeaning was per driver-race, which sits inside one circuit)
        out[c] = _solve(X[m], y[m], prior=beta_g, weight=weight, scale=scale_g)
        sub = d[m]
        n[c] = dict(laps=int(m.sum()), stints=int(sub["Stint"].nunique()), races=int(sub[["Year", "Race"]].drop_duplicates().shape[0]),
                    perCompound={k: int(sub.loc[sub["C"] == k, "Stint"].nunique()) for k in DRY})
    return dict(global_=beta_g, circuits=out, n=n)


def _beta(model, circ):
    return model["circuits"].get(circ, model["global_"])


def tyre_effect(beta, comp, age):
    """Seconds slower than a brand-new tyre of the same compound after `age` laps (fuel taken out)."""
    i = DRY.index(comp)
    age = np.asarray(age, float)
    return beta[3 + i] * (age - 0) + beta[6 + i] * (age * age) / 100.0


def _lap_effect(beta, lap, comp, age):
    lap, age = np.asarray(lap, float), np.asarray(age, float)
    comp = np.asarray(comp)
    eff = beta[0] * lap
    for i, k in enumerate(DRY):
        m = comp == k
        off = 0.0 if i == 0 else beta[i]
        eff = eff + np.where(m, off + beta[3 + i] * age + beta[6 + i] * age * age / 100.0, 0.0)
    return eff


# ---------- walk-forward check ----------

def _old_slopes(train):
    """The method the export used before: a straight line through each stint per circuit and compound (fuel left in)."""
    out = {}
    for (circ, c), h in train.groupby(["Circuit", "C"]):
        if h["Stint"].nunique() < 8:
            continue
        x = h["Age"] - h.groupby("Stint")["Age"].transform("mean")
        yy = h["LapTime"] - h.groupby("Stint")["LapTime"].transform("mean")
        if float((x * x).sum()) > 0:
            out[(circ, c)] = float((x * yy).sum() / (x * x).sum())
    glob = {}
    for c, h in train.groupby("C"):
        x = h["Age"] - h.groupby("Stint")["Age"].transform("mean")
        yy = h["LapTime"] - h.groupby("Stint")["LapTime"].transform("mean")
        glob[c] = float((x * yy).sum() / (x * x).sum()) if float((x * x).sum()) > 0 else 0.0
    return out, glob


def predict_stints(model, test, old=None):
    """Per test lap after each stint's anchor: actual, and predictions from the model and the baselines."""
    rows = []
    for (circ, stint), s in test.groupby(["Circuit", "Stint"]):
        s = s.sort_values("LapNumber")
        if len(s) <= ANCHOR:
            continue
        a, r = s.iloc[:ANCHOR], s.iloc[ANCHOR:]
        base = a["LapTime"].mean()
        res = dict(Year=r["Year"].to_numpy(), Race=r["Race"].to_numpy(), Circuit=circ, C=r["C"].to_numpy(), Ahead=(r["Age"] - a["Age"].mean()).to_numpy(),
                   Actual=r["LapTime"].to_numpy(), Flat=np.full(len(r), base))
        if model is not None:
            b = _beta(model, circ)
            ea = _lap_effect(b, a["LapNumber"], a["C"], a["Age"]).mean()
            res["Model"] = base + _lap_effect(b, r["LapNumber"], r["C"], r["Age"]) - ea
        if old is not None:
            per, glob = old
            k = per.get((circ, s["C"].iloc[0]), glob.get(s["C"].iloc[0], 0.0))
            res["Line"] = base + k * (r["Age"].to_numpy() - a["Age"].mean())
        rows.append(pd.DataFrame(res))
    return pd.concat(rows, ignore_index=True) if rows else pd.DataFrame()


def predict_next_stints(model, test, old=None):
    """The strategy question: from a driver's last ANCHOR green laps before a stop, predict their laps on the next set.
    This needs the fuel effect apart from wear and the gap between compounds, which a within-stint line can't give."""
    rows = []
    for (year, race, drv), g in test.groupby(["Year", "Race", "Driver"]):
        stints = [s.sort_values("LapNumber") for _, s in g.groupby("Stint", sort=False)]
        stints.sort(key=lambda s: s["LapNumber"].iloc[0])
        for prev, nxt in zip(stints, stints[1:]):
            a = prev.iloc[-ANCHOR:]
            base = a["LapTime"].mean()
            circ = nxt["Circuit"].iloc[0]
            res = dict(Year=nxt["Year"].to_numpy(), Race=nxt["Race"].to_numpy(), Circuit=circ, C=nxt["C"].to_numpy(),
                       Ahead=(nxt["LapNumber"] - a["LapNumber"].mean()).to_numpy(), Actual=nxt["LapTime"].to_numpy(), Flat=np.full(len(nxt), base))
            if model is not None:
                b = _beta(model, circ)
                res["Model"] = base + _lap_effect(b, nxt["LapNumber"], nxt["C"], nxt["Age"]) - _lap_effect(b, a["LapNumber"], a["C"], a["Age"]).mean()
                gb = model["global_"]  # the same model with no circuit of its own, to show what per-circuit fits add
                res["Global"] = base + _lap_effect(gb, nxt["LapNumber"], nxt["C"], nxt["Age"]) - _lap_effect(gb, a["LapNumber"], a["C"], a["Age"]).mean()
            if old is not None:
                per, glob = old
                # what the export showed before: textbook fuel gain, straight-line wear per compound, no gap between compounds
                k = lambda c: per.get((circ, c), glob.get(c, 0.0)) + FUEL_GAIN
                eff = lambda d: -FUEL_GAIN * d["LapNumber"].to_numpy(float) + np.array([k(c) for c in d["C"]]) * d["Age"].to_numpy(float)
                res["Line"] = base + eff(nxt) - eff(a).mean()
            rows.append(pd.DataFrame(res))
    return pd.concat(rows, ignore_index=True) if rows else pd.DataFrame()


def _boot_ci(per_race, n=2000, seed=0):
    rng = np.random.default_rng(seed)
    v = per_race.to_numpy()
    if len(v) < 5:
        return None
    means = v[rng.integers(0, len(v), (n, len(v)))].mean(1)
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def backtest(d, first_test=None, weight=PRIOR_LAPS, task="next"):
    """Walk-forward by season. Returns per-lap predictions for every test season (each fitted only on seasons before it).
    task 'next' predicts the stint after a stop (the ship test); 'within' predicts the rest of a stint from its start."""
    years = sorted(d["Year"].unique())
    tests = [y for y in years[1:] if first_test is None or y >= first_test]
    out = []
    for y in tests:
        train, test = d[d["Year"] < y], d[d["Year"] == y]
        if train.empty or test.empty:
            continue
        how = predict_next_stints if task == "next" else predict_stints
        p = how(fit(train, weight), test, _old_slopes(train))
        out.append(p)
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame()


def evaluate(pred):
    """Mean absolute error per method, the model's gain over the best baseline with a race-clustered 95% CI, and the ship call."""
    if pred.empty or "Model" not in pred:
        return None
    err = {m: (pred[m] - pred["Actual"]).abs() for m in ("Flat", "Line", "Global", "Model") if m in pred}
    mae = {m: round(float(e.mean()), 3) for m, e in err.items()}
    best = min((m for m in mae if m in ("Flat", "Line")), key=mae.get)
    diff = (err["Model"] - err[best]).groupby([pred["Year"], pred["Race"]]).mean()
    ci = _boot_ci(diff)
    late = pred["Ahead"] >= 10
    late_mae = {m: round(float(e[late].mean()), 3) for m, e in err.items()} if late.any() else {}
    return dict(laps=int(len(pred)), races=int(diff.shape[0]), years=sorted(int(y) for y in pred["Year"].unique()), mae=mae, lateMae=late_mae,
                baseline=best, gain=round(float(diff.mean()), 3), ci=[round(ci[0], 3), round(ci[1], 3)] if ci else None,
                ships=bool(ci is not None and ci[1] < 0))


# ---------- what the site gets ----------

def _cliffless(beta, comp, max_age):
    """The fitted curve, cut at the longest age the data supports for this compound."""
    ages = [a for a in AGES if a < max_age] + [int(max_age)]
    return [[a, round(float(tyre_effect(beta, comp, a)), 2)] for a in ages]


def site_profiles(d, model):
    """Per circuit: fuel effect a lap, how much each compound is off the soft when new, and the wear curve per compound."""
    out = {}
    if model is None:
        return out
    for circ, h in d.groupby("Circuit"):
        b = model["circuits"][circ]
        n = model["n"][circ]
        comps = {}
        for i, c in enumerate(DRY):
            hc = h[h["C"] == c]
            if hc["Stint"].nunique() < 5:
                continue
            max_age = float(hc["Age"].quantile(0.9))
            # past the curve's peak the fit would say an older tyre gets quicker: that is who ran long (and why), not rubber
            if b[6 + i] < 0:
                max_age = min(max_age, -50.0 * b[3 + i] / b[6 + i])
            mid = min(max(10.0, round(hc["Age"].median())), max_age)
            # average seconds a lap lost per lap of age over a typical stint: the curve's slope from new to its usual length
            slope = float(tyre_effect(b, c, mid) / mid) if mid > 0 else float(b[3 + i])
            comps[c] = dict(perLap=round(slope, 3), offset=round(0.0 if i == 0 else float(b[i]), 2), stints=n["perCompound"][c],
                            maxAge=int(max_age), curve=_cliffless(b, c, max_age))
        if comps:
            out[circ] = dict(fuel=round(float(-b[0]), 3), races=n["races"], stints=n["stints"], compounds=comps)
    return out


def build(state, first_test=None):
    """Everything the export needs: per-circuit profiles (from all data), the walk-forward check, and whether it ships."""
    d = racing_laps(state)
    if d.empty:
        return None
    check = evaluate(backtest(d, first_test)) if d["Year"].nunique() > 1 else None
    if check:
        check["withinStint"] = evaluate(backtest(d, first_test, task="within"))
    model = fit(d)
    return dict(circuits=site_profiles(d, model), check=check, ships=bool(check and check["ships"]))
