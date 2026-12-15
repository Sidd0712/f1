from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from live import battles as bt

ROOT = Path(__file__).resolve().parent.parent


def car(d, pos, lead, cmp="M", age=5, pit=False):
    return dict(d=d, pos=pos, gap=None, lead=lead, cmp=cmp, age=age, pit=pit, out=False)


def states(n_laps=12, gaps=None):
    # BBB closes on AAA from 2.5 s at 0.3 s/lap unless gaps given; CCC 10 s back
    gaps = gaps or {n: 2.5 - 0.3 * (n - 1) for n in range(1, n_laps + 1)}
    return {n: dict(sc=False, cars=[car("AAA", 1, 0.0), car("BBB", 2, gaps[n], age=3), car("CCC", 3, gaps[n] + 10)])
            for n in range(1, n_laps + 1)}


def test_pairs_at_features():
    rows = bt.pairs_at(states(), 6)
    assert len(rows) == 1
    r = rows[0]
    assert (r["C"], r["A"], r["PC"], r["PA"]) == ("BBB", "AAA", 2, 1)
    assert abs(r["Gap"] - 1.0) < 1e-9 and abs(r["Pace3"] - 0.3) < 1e-9 and abs(r["Trend"] - 0.3) < 1e-9
    assert abs(r["Close2"] - 0.6) < 1e-9 and r["CmpD"] == 0 and r["AgeD"] == 2


def test_sc_in_history_excludes_pair():
    s = states()
    s[4]["sc"] = True
    assert bt.pairs_at(s, 6) == []
    assert len(bt.pairs_at(s, 9)) == 1


def test_pit_excludes_pair():
    s = states()
    s[5]["cars"][1]["pit"] = True
    assert bt.pairs_at(s, 6) == []


def test_missing_age_uses_nan():
    s = states()
    s[6]["cars"][1]["age"] = None
    assert np.isnan(bt.pairs_at(s, 6)[0]["AgeD"])


def test_outcome_labels():
    g = {n: 2.5 - 0.3 * (n - 1) for n in range(1, 13)}
    g[7], g[8], g[9] = 0.7, 0.4, -0.2
    s = states(gaps=g)
    assert bt.outcome(s, 6, "BBB", "AAA", 5) == {"catch_lap": 1, "pass_lap": 3}
    s[8]["sc"] = True
    assert bt.outcome(s, 6, "BBB", "AAA", 5) is None


EXPORT_2026_20 = ROOT / "site" / "public" / "data" / "races" / "2026-20"


@pytest.mark.skipif(not (EXPORT_2026_20 / "meta.json").exists(), reason="needs the 2026-20 race export from Databricks (site/public/data is gitignored)")
def test_parity_with_bench2():
    laps, meta = bt.load_export(EXPORT_2026_20)
    got = pd.DataFrame(bt.training_rows(laps, meta, "2026-20")).sort_values(["Lap", "C"]).reset_index(drop=True)
    want = pd.read_csv(ROOT / "live" / "testdata" / "pairs_2026_20.csv").sort_values(["Lap", "C"]).reset_index(drop=True)
    assert len(got) == len(want)
    assert (got["C"] == want["C"]).all() and (got["Lap"] == want["Lap"]).all()
    cols = bt.FE + ["Rate3", "CatchLap", "PassLap"]
    assert np.allclose(got[cols].astype(float).values, want[cols].astype(float).values, equal_nan=True)


def synth(n=400, seed=0):
    rng = np.random.default_rng(seed)
    X = rng.normal(size=(n, len(bt.FE)))
    lap = np.where(rng.random(n) < 0.4, rng.integers(1, 6, n), 0)
    return X, lap


def cfg(X, lap):
    return {"features": bt.FE, "median": {f: 0.5 for f in bt.FE}, "clip": 5, "catch": bt.fit_hazard(X, lap),
            "pass_shadow": bt.fit_hazard(X, lap), "pass_lookup": {"0,0": .3, "0,1": .5, "1,0": .2, "1,1": .4}, "trend_sd": 0.5}


def test_hazard_matches_sklearn():
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    X, lap = synth()
    xs, ks, ys = [], [], []
    for k in range(1, 6):
        risk = (lap == 0) | (lap >= k)
        xs.append(X[risk]); ks.append(np.full(risk.sum(), k)); ys.append((lap[risk] == k).astype(int))
    m = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=3000)).fit(bt.design(np.vstack(xs), np.concatenate(ks)), np.concatenate(ys))
    h = np.stack([m.predict_proba(bt.design(X, np.full(len(X), k)))[:, 1] for k in range(1, 6)], 1)
    want = 1 - np.cumprod(1 - h, 1)
    got = bt.Hazard(cfg(X, lap)).cum([dict(zip(bt.FE, r)) for r in X])
    assert np.allclose(got, want, atol=1e-9)


def test_headline_lap():
    assert bt.headline_lap([0.2, 0.45, 0.55, 0.6, 0.7]) == 3
    assert bt.headline_lap([0.1, 0.2, 0.3, 0.4, 0.49]) is None


def test_hazard_fills_median():
    hz = bt.Hazard(cfg(*synth()))
    r = dict(zip(bt.FE, [1.5, 0.2, 0.1, 0.1, 0.0, np.nan, 0]))
    assert np.allclose(hz.cum([r]), hz.cum([dict(r, AgeD=0.5)]))


def test_pass_lookup_bands():
    hz = bt.Hazard(cfg(*synth()))
    assert hz.pass_p(dict(Gap=0.4, Close2=0.3)) == 0.5
    assert hz.pass_p(dict(Gap=0.8, Close2=0.1)) == 0.2
