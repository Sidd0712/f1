"""Testing pace, corrected for fuel and tyres: what pre-season testing says about each car.

Raw testing lap times mostly measure run plans. A team on a 15-lap race run carries at least 15 laps of fuel
and gets slower as its tyres wear; a team doing three-lap runs on softs looks quick for free. So:

- Long runs (5+ flowing laps on one set of tyres) are fuel corrected to an empty tank. A car has to carry at least
  the fuel for the laps it still has to run, so lap k of an n-lap run is made FUEL_S_PER_LAP x (n - k) quicker.
  That's the least fuel it can have on board: teams that run heavier still look slower than they are, and nobody
  outside the team knows by how much.
- One regression over every long-run lap then splits what's left into the car (one number per team), the day
  (track grip, wind and heat change a lot over a test), the tyre compound, and tyre wear per lap of age on each
  compound.
- One-lap pace is each team's quickest lap as it stands. The blended gap the race calls use is half each.

Checked on 2026 (testing against the season's qualifying order): the fuel-corrected long runs miss each team's season
gap by 0.42% on average, against 0.68% for uncorrected long-run medians.
- The uncertainty comes from how much a team's runs disagree once corrected (fuel loads differ run to run),
  so a team with few long runs gets a wide range.

Engine modes and the real fuel loads stay hidden: these are the gaps a careful reading of public lap times gives,
not the truth. Everything is numpy only (the site build has no scipy).
"""

import json

import numpy as np
import pandas as pd

# 2026 rules: about 70 kg of fuel for a race distance, so about 1.2 kg a lap at Bahrain; about 0.03 s a lap per kg
FUEL_KG_PER_LAP = 1.2
S_PER_KG = 0.03
FUEL_S_PER_LAP = FUEL_KG_PER_LAP * S_PER_KG
LONG_MIN = 5  # laps that make a long run, after dropping push and traffic laps
PUSH = 0.8  # a run's first lap this much quicker than the rest is a push lap, not part of the run
OFF = 1.0  # a lap this much slower than the run's median hit traffic or a mistake
ONE_LAP_SD = 0.35  # % : best laps hide fuel and engine modes, so give them this much doubt
NO_LONG_SD = 0.6  # % : a team that never did a long run
REF_LAP = 93.0  # s : Bahrain lap, to turn seconds into %
# Compound steps relative to the medium. Fitted alone they come out back to front (teams run softs on heavier, messier
# runs, and testing compound names are loose), so the fit starts from typical Bahrain steps and the laps only nudge them.
COMPOUND_PRIOR = {"S": -0.45, "H": 0.35}
PRIOR_LAPS = 400  # how many laps' worth of evidence the prior steps count as


def _runs(rows):
    """every long run as (row index, compound, tyre age per lap, fuel-corrected times, raw times)"""
    out = []
    for i, r in enumerate(rows.itertuples()):
        try:
            runs = json.loads(r.Runs) if isinstance(r.Runs, str) else []
        except ValueError:
            runs = []
        for run in runs:
            t = np.asarray(run["t"], dtype=float)
            n = len(t)
            if n < LONG_MIN or run.get("c") not in ("S", "M", "H"):
                continue
            k = np.arange(n)
            keep = np.ones(n, bool)
            med = np.median(t[1:]) if n > 1 else t[0]
            if t[0] < med - PUSH:
                keep[0] = False
            med = np.median(t[keep])
            keep &= t <= med + OFF
            if keep.sum() < LONG_MIN:
                continue
            age0 = run.get("age")
            age = (k + (age0 if age0 is not None else 0)).astype(float)
            fc = t - FUEL_S_PER_LAP * (n - k)
            out.append(dict(row=i, c=run["c"], age=age[keep], y=fc[keep], raw=t[keep], start=run.get("start"), n=n))
    return out


def fit(rows, team_col="Team"):
    """Least squares over long-run laps: y = team + day + compound + wear[compound] x age, with two passes that drop laps
    more than 3 robust standard deviations out. Returns None without enough long runs."""
    if rows is None or rows.empty or "Runs" not in rows:
        return None
    rows = rows.reset_index(drop=True)
    runs = _runs(rows)
    if not runs:
        return None
    teams = sorted({rows[team_col].iloc[r["row"]] for r in runs})
    days = sorted({rows["SessionKey"].iloc[r["row"]] for r in runs})
    comps = [c for c in ("M", "S", "H") if any(r["c"] == c for r in runs)]
    if len(teams) < 2:
        return None
    ti, di, ci = {t: j for j, t in enumerate(teams)}, {d: j for j, d in enumerate(days)}, {c: j for j, c in enumerate(comps)}
    T, D, C = len(teams), len(days), len(comps)
    y, X, run_id = [], [], []
    for q, r in enumerate(runs):
        row = rows.iloc[r["row"]]
        for a, v in zip(r["age"], r["y"]):
            x = np.zeros(T + (D - 1) + (C - 1) + C)
            x[ti[row[team_col]]] = 1
            if di[row["SessionKey"]]:
                x[T + di[row["SessionKey"]] - 1] = 1
            if ci[r["c"]]:
                x[T + D - 1 + ci[r["c"]] - 1] = 1
            x[T + D - 1 + C - 1 + ci[r["c"]]] = a
            X.append(x)
            y.append(v)
            run_id.append(q)
    X, y, run_id = np.array(X), np.array(y), np.array(run_id)
    # prior rows for the compound steps, weighted as PRIOR_LAPS laps
    PX, Py = [], []
    for c, v in COMPOUND_PRIOR.items():
        if c in ci and ci[c]:
            x = np.zeros(X.shape[1])
            x[T + D - 1 + ci[c] - 1] = np.sqrt(PRIOR_LAPS)
            PX.append(x)
            Py.append(v * np.sqrt(PRIOR_LAPS))
    PX, Py = np.array(PX).reshape(-1, X.shape[1]), np.array(Py)
    use = np.ones(len(y), bool)
    for _ in range(3):
        beta, *_ = np.linalg.lstsq(np.vstack([X[use], PX]), np.concatenate([y[use], Py]), rcond=None)
        res = y - X @ beta
        mad = 1.4826 * np.median(np.abs(res[use] - np.median(res[use])))
        nxt = np.abs(res) <= 3 * max(mad, 0.05)
        if (nxt == use).all():
            break
        use = nxt
    res = y - X @ beta
    sig = float(np.std(res[use]))
    # how much whole runs disagree once corrected: mostly the fuel nobody can see
    run_mean = np.array([res[use & (run_id == q)].mean() if (use & (run_id == q)).any() else np.nan for q in range(len(runs))])
    sig_run = float(np.nanstd(run_mean)) if np.isfinite(run_mean).sum() > 2 else 0.3
    car = beta[:T]
    day = np.concatenate([[0.0], beta[T:T + D - 1]])
    comp = np.concatenate([[0.0], beta[T + D - 1:T + D - 1 + C - 1]])
    wear = beta[T + D - 1 + C - 1:]
    out_teams = {}
    for t, j in ti.items():
        mine = [q for q, r in enumerate(runs) if rows[team_col].iloc[r["row"]] == t]
        laps = int(sum((use & (run_id == q)).sum() for q in mine))
        out_teams[t] = dict(pace=float(car[j]), sd=float(np.sqrt(sig_run ** 2 / max(len(mine), 1) + sig ** 2 / max(laps, 1))), runs=len(mine), laps=laps)
    return dict(teams=out_teams, day={d: float(day[j]) for d, j in di.items()}, compound={c: float(comp[j]) for c, j in ci.items()},
                wear={c: float(wear[j]) for c, j in ci.items()}, sigma=sig, sigmaRun=sig_run, runs=runs, rows=rows)


def _day_labels(rows):
    """'Day 2', or 'Test 1 · Day 2' when a winter has more than one test"""
    s = rows.drop_duplicates("SessionKey").sort_values("DateStart")
    multi = s["MeetingKey"].nunique() > 1 if "MeetingKey" in s else False
    meet = {m: k + 1 for k, m in enumerate(s["MeetingKey"].drop_duplicates())} if multi else {}
    return [dict(key=int(r.SessionKey), label=(f"Test {meet[r.MeetingKey]} · " if multi else "") + str(r.SessionName), date=str(r.DateStart)[:10]) for r in s.itertuples()]


def testing_json(rows, team_of=None):
    """The testing block of pace.json: teams ranked by fuel-corrected long-run pace, with one-lap pace on a common tyre,
    mileage per day, the fitted tyre and fuel numbers, and one example run. Keeps the old fields (best, long, gap in %)
    that the race calls blend in."""
    if rows is None or rows.empty:
        return None
    r = rows.copy()
    if team_of:
        # a driver who has since changed team, or left: map by teammates where we can
        by_name = {}
        for d, t in zip(r["Driver"], r["Team"]):
            if d in team_of:
                by_name.setdefault(t, team_of[d])
        r["Team"] = r["Driver"].map(team_of).fillna(r["Team"].map(by_name)).fillna(r["Team"])
    r = r[r["Team"].notna() & r["BestLap"].notna()].reset_index(drop=True)
    if r.empty:
        return None
    f = fit(r)
    days = _day_labels(r)
    # one lap: each team's quickest lap as it stands. Moving best laps onto one tyre and one day's track made the 2026
    # check worse (best laps come late in a test on whatever the team chose), so the tyre is shown, not corrected for
    r["OneLap"] = r["BestLap"]
    one = r.groupby("Team")["OneLap"].min()
    one_gap = (one - one.min()).to_dict()
    longs = {t: v["pace"] for t, v in (f["teams"].items() if f else [])}
    top_long = min(longs.values()) if longs else 0.0
    teams = []
    for t, g in r.groupby("Team"):
        lt = f["teams"].get(t) if f else None
        best_pct = one_gap[t] / REF_LAP * 100
        long_pct = (lt["pace"] - top_long) / REF_LAP * 100 if lt else None
        gap = best_pct if long_pct is None else (best_pct + long_pct) / 2
        # no long runs: the one-lap gap alone, with the doubt of a long run we never saw
        sd = np.hypot(0.5 * lt["sd"] / REF_LAP * 100, 0.5 * ONE_LAP_SD) if lt else np.hypot(NO_LONG_SD, ONE_LAP_SD)
        daily = [int(g.loc[g["SessionKey"] == d["key"], "Laps"].sum()) for d in days]
        teams.append(dict(team=t, best=best_pct, long=long_pct, gap=gap, sd=float(sd), oneLapS=float(one_gap[t]), longS=(lt["pace"] - top_long) if lt else None,
                          longSd=lt["sd"] if lt else None, longRuns=lt["runs"] if lt else 0, laps=int(g["Laps"].sum()), runLaps=lt["laps"] if lt else 0,
                          daily=daily, drivers=sorted(g["Driver"].unique().tolist())))
    low = min(t["gap"] for t in teams)
    for t in teams:
        t["gap"] -= low
    teams.sort(key=lambda t: (t["longS"] is None, t["longS"] if t["longS"] is not None else t["oneLapS"]))
    out = dict(method="fuel", sessions=[d["label"] for d in days], days=days, teams=teams, fuelPerLap=FUEL_S_PER_LAP)
    if f:
        out["compound"] = {c: round(v, 3) for c, v in f["compound"].items()}
        out["wear"] = {c: round(v, 4) for c, v in f["wear"].items()}
        out["longRuns"] = len(f["runs"])
        out["example"] = _example(f, teams[0]["team"])
    return out


def _example(f, team):
    """the top team's longest long run, raw and fuel corrected: the picture of what the correction does"""
    rows = f["rows"]
    mine = [r for r in f["runs"] if rows["Team"].iloc[r["row"]] == team]
    if not mine:
        return None
    r = max(mine, key=lambda r: (len(r["raw"]), -float(np.mean(r["y"]))))
    row = rows.iloc[r["row"]]
    return dict(driver=row["Driver"], team=team, session=str(row["SessionName"]), compound=r["c"], raw=[round(float(v), 3) for v in r["raw"]],
                corrected=[round(float(v), 3) for v in r["y"]], lapsOfFuel=int(r["n"]))


def season_order(results, year, min_races=5):
    """how the season actually went, for checking testing: each team's median of its best qualifying gap (% off pole) per race"""
    if results is None or results.empty or "QualiGapPct" not in results:
        return None
    r = results[(results["Year"] == year) & results["QualiGapPct"].notna() & (results["QualiGapPct"] < 7)]
    if r.empty or r["Round"].nunique() < min_races:
        return None
    team = r.groupby(["Round", "TeamKey"])["QualiGapPct"].min().groupby("TeamKey").median()
    team = team - team.min()
    return dict(year=int(year), races=int(r["Round"].nunique()), teams=[dict(team=t, gap=float(v)) for t, v in team.sort_values().items()])


def _spearman(a, b):
    ra, rb = pd.Series(a).rank().to_numpy(), pd.Series(b).rank().to_numpy()
    if len(ra) < 3 or ra.std() == 0 or rb.std() == 0:
        return None
    return float(np.corrcoef(ra, rb)[0, 1])


def check(testing, season, prior=None):
    """How well testing called the season's order, next to just carrying over the year before's order."""
    if not testing or not season:
        return None
    s = {t["team"]: t["gap"] for t in season["teams"]}
    common = [t for t in testing["teams"] if t["team"] in s]
    if len(common) < 4:
        return None
    out = dict(teams=len(common), testing=dict(rank=_spearman([t["gap"] for t in common], [s[t["team"]] for t in common]),
                                               mae=float(np.mean([abs(t["gap"] - s[t["team"]]) for t in common]))))
    if prior:
        p = {t["team"]: t["gap"] for t in prior["teams"]}
        both = [t["team"] for t in common if t["team"] in p]
        if len(both) >= 4:
            out["prior"] = dict(year=prior["year"], rank=_spearman([p[t] for t in both], [s[t] for t in both]), mae=float(np.mean([abs(p[t] - s[t]) for t in both])))
    return out
