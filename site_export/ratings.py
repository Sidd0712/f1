"""Car-adjusted driver ratings: how much faster a driver is than an average F1 driver in the same car.

Two kinds of evidence, fitted separately:
- qualifying: each driver's best qualifying lap as % off pole (f1_race_results.QualiGapPct)
- race pace: the median of a driver's clean race laps against the field on the same lap, in % (f1_replay_lap_state.LapTime)

The model only ever compares drivers in the same car on the same day. Every team at every race gets its own
car term (a fixed effect), so a driver's number comes from beating or trailing their teammate. Drivers who change
teams chain those comparisons together across the grid. On top of a career skill each driver gets a season form
term, both shrunk towards an average driver (Gaussian priors), with the prior widths and the noise picked by the
marginal likelihood. The posterior is exact (linear Gaussian), so every rating comes with a standard deviation.

Ratings are reported as seconds per lap on a 90-second lap, positive = faster than an average driver in that car.
"""

import numpy as np
import pandas as pd

LAP = 90.0  # seconds: % of lap time -> seconds on a typical lap
MIN_SESSIONS = 4  # a season with fewer teammate comparisons than this is not shown
QUALI_SPLIT = 2.5  # % between teammates beyond which a session says nothing about pace (crash, no time, rain timing)
RACE_SPLIT = 3.0
CLEAN_LAPS = 10  # fewer clean race laps than this and a race is left out
SLOW_LAP = 1.05  # a lap this much slower than the field's median on that lap is traffic, damage or an incident


def quali_obs(results):
    """One row per driver per qualifying: Year, Race, Team, Driver, Y (% off pole)."""
    r = results.dropna(subset=["QualiGapPct"])
    r = r[r["QualiGapPct"] < 7]  # outside 107%: a lap that never happened, or a session wrecked by rain
    return pd.DataFrame({"Year": r["Year"].astype(int), "Race": r["Race"], "Team": r["TeamKey"], "Driver": r["Driver"],
                         "Y": r["QualiGapPct"].astype(float)}).reset_index(drop=True)


def race_obs(state, results):
    """One row per driver per race: the median of their clean laps against the field's median on that lap, in %."""
    if state is None or "LapTime" not in state:  # lap state from before phase_3_battles stored lap times
        return pd.DataFrame(columns=["Year", "Race", "Team", "Driver", "Y", "Laps"])
    s = state.dropna(subset=["LapTime"]).copy()
    if not pd.api.types.is_numeric_dtype(s["LapTime"]):
        s["LapTime"] = pd.to_timedelta(s["LapTime"]).dt.total_seconds()
    s = s[s["LapNumber"] > 1].sort_values(["Year", "Race", "Driver", "LapNumber"]).copy()
    if s.empty:
        return pd.DataFrame(columns=["Year", "Race", "Team", "Driver", "Y", "Laps"])
    pit = s["HasPit"].fillna(0).astype(int) > 0
    out_lap = pit.groupby([s["Year"], s["Race"], s["Driver"]]).shift(1, fill_value=False)
    neutral = s["SC"].fillna(False).astype(bool) | s.get("VSC", pd.Series(False, index=s.index)).fillna(False).astype(bool)
    after = neutral.groupby([s["Year"], s["Race"], s["Driver"]]).shift(1, fill_value=False)  # the restart lap
    s = s[~pit & ~out_lap & ~neutral & ~after & (s["LapTime"] > 0)]
    med = s.groupby(["Year", "Race", "LapNumber"])["LapTime"].transform("median")
    s = s.assign(Rel=(s["LapTime"] / med - 1) * 100)
    s = s[s["Rel"] < (SLOW_LAP - 1) * 100]
    g = s.groupby(["Year", "Race", "Driver"])["Rel"].agg(["median", "size"]).reset_index()
    g = g[g["size"] >= CLEAN_LAPS]
    team = results[["Year", "Race", "Driver", "TeamKey"]].drop_duplicates(["Year", "Race", "Driver"])
    g = g.merge(team, on=["Year", "Race", "Driver"], how="inner")
    return pd.DataFrame({"Year": g["Year"].astype(int), "Race": g["Race"], "Team": g["TeamKey"], "Driver": g["Driver"],
                         "Y": g["median"].astype(float), "Laps": g["size"].astype(int)}).reset_index(drop=True)


def teammate_pairs(obs, split):
    """Keep team-race groups with two or more drivers whose spread is believable."""
    g = obs.groupby(["Year", "Race", "Team"])["Y"]
    keep = (g.transform("size") >= 2) & ((g.transform("max") - g.transform("min")) <= split)
    return obs[keep].reset_index(drop=True)


def _design(obs):
    drivers = sorted(obs["Driver"].unique())
    dy = sorted(set(zip(obs["Driver"], obs["Year"])))
    di = {d: i for i, d in enumerate(drivers)}
    yi = {k: i for i, k in enumerate(dy)}
    n, p = len(obs), len(drivers) + len(dy)
    Z = np.zeros((n, p))
    rows = np.arange(n)
    Z[rows, [di[d] for d in obs["Driver"]]] = 1
    Z[rows, [len(drivers) + yi[k] for k in zip(obs["Driver"], obs["Year"])]] = 1
    return Z, drivers, dy


def _within(obs, X):
    """Subtract each team-race group's mean: what is left is purely teammate against teammate."""
    gid = obs.groupby(["Year", "Race", "Team"]).ngroup().to_numpy()
    G = gid.max() + 1
    cnt = np.bincount(gid, minlength=G)
    if X.ndim == 1:
        return X - (np.bincount(gid, X, minlength=G) / cnt)[gid], G
    sums = np.zeros((G, X.shape[1]))
    np.add.at(sums, gid, X)
    return X - (sums / cnt[:, None])[gid], G


def _evidence(ZZ, Zy, yy, dof, n_skill, log_sig, log_skill, log_form):
    """Log marginal likelihood of the within-team data for one choice of noise and prior widths."""
    s2, a, b = np.exp(2 * log_sig), np.exp(2 * log_skill), np.exp(2 * log_form)
    lam = np.r_[np.full(n_skill, a), np.full(ZZ.shape[0] - n_skill, b)]
    A = ZZ / s2 + np.diag(1 / lam)
    L = np.linalg.cholesky(A)
    v = np.linalg.solve(L, Zy / s2)
    logdet = 2 * np.log(np.diag(L)).sum() + np.log(lam).sum()  # log|I + Lam Z'MZ / s2|
    return -0.5 * (dof * np.log(s2) + logdet + yy / s2 - v @ v)


def fit(obs, max_iter=40):
    """Posterior for career skill and season form. Returns a dict with per-season and career ratings (in %)."""
    Z, drivers, dy = _design(obs)
    Zw, G = _within(obs, Z)
    yw, _ = _within(obs, obs["Y"].to_numpy(float))
    ZZ, Zy, yy, dof = Zw.T @ Zw, Zw.T @ yw, yw @ yw, len(obs) - G
    k = len(drivers)
    # coordinate search on a log grid (no scipy on the CI runner)
    theta = np.log([max(np.sqrt(yy / max(dof, 1)), 1e-3), 0.3, 0.15])
    best = _evidence(ZZ, Zy, yy, dof, k, *theta)
    step = 0.5
    for _ in range(max_iter):
        moved = False
        for j in range(3):
            for d in (-step, step):
                t = theta.copy()
                t[j] = np.clip(t[j] + d, np.log(1e-3), np.log(5))
                e = _evidence(ZZ, Zy, yy, dof, k, *t)
                if e > best + 1e-9:
                    best, theta, moved = e, t, True
        if not moved:
            step /= 2
            if step < 0.01:
                break
    sig, tau_s, tau_f = np.exp(theta)
    lam = np.r_[np.full(k, tau_s ** 2), np.full(len(dy), tau_f ** 2)]
    A = ZZ / sig ** 2 + np.diag(1 / lam)
    cov = np.linalg.inv(A)
    mean = cov @ Zy / sig ** 2
    # a season rating is skill + that season's form
    di = {d: i for i, d in enumerate(drivers)}
    seasons = {}
    for j, (d, y) in enumerate(dy):
        i, f = di[d], k + j
        m = mean[i] + mean[f]
        v = cov[i, i] + cov[f, f] + 2 * cov[i, f]
        seasons[(d, int(y))] = (m, np.sqrt(max(v, 0)))
    career = {d: (mean[di[d]], np.sqrt(cov[di[d], di[d]])) for d in drivers}
    return dict(seasons=seasons, career=career, cov=cov, mean=mean, index=dict(drivers=di, dy={k_: k + j for j, k_ in enumerate(dy)}),
                sigma=float(sig), tauSkill=float(tau_s), tauForm=float(tau_f), n=int(len(obs)), groups=int(G))


def _sec(pct):
    """% slower -> seconds per lap faster (positive = quicker than an average driver)."""
    return -pct / 100 * LAP


def _rating(m, sd):
    return dict(m=round(float(_sec(m)), 3), sd=round(float(abs(_sec(sd))), 3))


def _h2h(obs):
    """Teammate head-to-head per driver-season: sessions where they beat / trailed a teammate."""
    out = {}
    for _, g in obs.groupby(["Year", "Race", "Team"]):
        if len(g) < 2:
            continue
        for a in g.itertuples():
            for b in g.itertuples():
                if a.Driver == b.Driver:
                    continue
                w = out.setdefault((a.Driver, int(a.Year)), {}).setdefault(b.Driver, [0, 0])
                w[0 if a.Y < b.Y else 1] += 1
    return out


def _car_gap(obs, fitted):
    """Each team-season's own pace with an average driver aboard: % off the quickest car, median over races."""
    s = fitted["seasons"]
    o = obs.assign(Adj=[y - s[(d, int(yr))][0] for y, d, yr in zip(obs["Y"], obs["Driver"], obs["Year"])])
    per = o.groupby(["Year", "Race", "Team"])["Adj"].mean().reset_index()
    per["Adj"] -= per.groupby(["Year", "Race"])["Adj"].transform("min")
    return per.groupby(["Year", "Team"])["Adj"].median().to_dict()


def _p_ahead(fitted, a, b, year):
    """P(driver a's season rating beats teammate b's) from the joint posterior."""
    ix, dy = fitted["index"]["drivers"], fitted["index"]["dy"]
    if (a, year) not in dy or (b, year) not in dy:
        return None
    w = np.zeros(len(fitted["mean"]))
    w[ix[a]] += 1
    w[dy[(a, year)]] += 1
    w[ix[b]] -= 1
    w[dy[(b, year)]] -= 1
    m, v = w @ fitted["mean"], w @ fitted["cov"] @ w
    from math import erf, sqrt
    return 0.5 * (1 + erf((-m) / sqrt(2 * max(v, 1e-12))))  # lower % = faster


def backtest(obs, last=3):
    """Honest check: fit on earlier seasons only, then call each teammate battle of the next season.

    Returns how often the driver rated quicker beforehand out-qualified (or out-raced) their teammate, over the last
    `last` seasons, counting only pairs where both drivers had a rating from earlier years.
    """
    years = sorted(obs["Year"].unique())
    hit = n = 0
    for y in years[-last:]:
        past, now = obs[obs["Year"] < y], obs[obs["Year"] == y]
        if past["Year"].nunique() < 2 or now.empty:
            continue
        f = fit(past)
        c = f["career"]
        for _, g in now.groupby(["Race", "Team"]):
            if len(g) != 2 or not all(d in c for d in g["Driver"]):
                continue
            a, b = g.itertuples()
            if c[a.Driver][0] == c[b.Driver][0] or a.Y == b.Y:
                continue
            hit += (c[a.Driver][0] < c[b.Driver][0]) == (a.Y < b.Y)
            n += 1
    return dict(years=[int(y) for y in years[-last:]], called=int(n), right=int(hit), rate=round(float(hit) / n, 3) if n else None)


def ratings_json(results, state, as_of=None):
    """ratings.json for the Drivers page. None when there is nothing to fit."""
    names = results.dropna(subset=["FullName"]).drop_duplicates("Driver", keep="last").set_index("Driver")["FullName"].to_dict() if "FullName" in results else {}
    team_of = results.sort_values(["Year", "Round"]).drop_duplicates(["Year", "Driver"], keep="last").set_index(["Year", "Driver"])["TeamKey"].to_dict()
    raw = {"quali": quali_obs(results), "race": race_obs(state, results)}
    kinds, obs, fits = {}, {}, {}
    for kind, split in (("quali", QUALI_SPLIT), ("race", RACE_SPLIT)):
        o = teammate_pairs(raw[kind], split) if len(raw[kind]) else raw[kind]
        if len(o) < 20:
            continue
        obs[kind], fits[kind] = o, fit(o)
        f = fits[kind]
        kinds[kind] = dict(sessions=int(o.groupby(["Year", "Race"]).ngroups), comparisons=f["groups"], noise=round(abs(_sec(f["sigma"])), 3),
                           spreadSkill=round(abs(_sec(f["tauSkill"])), 3), spreadForm=round(abs(_sec(f["tauForm"])), 3), check=backtest(o))
    if not fits:
        return None
    counts = {k: o.groupby(["Driver", "Year"]).size().to_dict() for k, o in obs.items()}
    h2h = {k: _h2h(o) for k, o in obs.items()}
    cars = {k: _car_gap(obs[k], fits[k]) for k in fits}
    years = sorted({int(y) for o in obs.values() for y in o["Year"].unique()})
    seasons = {}
    for y in years:
        rows = []
        who = sorted({d for f in fits.values() for (d, yy) in f["seasons"] if yy == y})
        for d in who:
            row = dict(code=d, name=names.get(d, d), team=team_of.get((y, d)))
            parts = []
            for k, f in fits.items():
                n = counts[k].get((d, y), 0)
                if (d, y) in f["seasons"] and n >= MIN_SESSIONS:
                    m, sd = f["seasons"][(d, y)]
                    row[k] = dict(**_rating(m, sd), n=int(n))
                    parts.append((m, sd))
                    mates = h2h[k].get((d, y), {})
                    if mates:
                        mate = max(mates, key=lambda x: sum(mates[x]))
                        p = _p_ahead(f, d, mate, y)
                        row[k]["mate"] = dict(code=mate, won=mates[mate][0], lost=mates[mate][1], pAhead=None if p is None else round(p, 3))
                    car = cars[k].get((y, row["team"]))
                    if car is not None:
                        row[k]["car"] = round(float(car), 3)
            if not parts:
                continue
            m = float(np.mean([p[0] for p in parts]))
            sd = float(np.sqrt(sum(p[1] ** 2 for p in parts)) / len(parts))
            row["overall"] = _rating(m, sd)
            rows.append(row)
        if rows:
            rows.sort(key=lambda r: -r["overall"]["m"])
            seasons[str(y)] = rows
    # car rank per season (on overall car pace: mean of the two kinds' car gaps)
    for y, rows in seasons.items():
        gaps = {}
        for r in rows:
            g = [r[k]["car"] for k in fits if k in r and "car" in r[k]]
            if g and r["team"]:
                gaps.setdefault(r["team"], []).append(float(np.mean(g)))
        order = sorted(gaps, key=lambda t: np.mean(gaps[t]))
        for r in rows:
            if r["team"] in order:
                r["carRank"] = order.index(r["team"]) + 1
                r["cars"] = len(order)
    career = {}
    for d in sorted({d for f in fits.values() for d in f["career"]}):
        c = dict(name=names.get(d, d))
        for k, f in fits.items():
            if d in f["career"]:
                c[k] = _rating(*f["career"][d])
        c["years"] = [int(y) for y in years if any(r["code"] == d for r in seasons.get(str(y), []))]
        if c["years"]:
            career[d] = c
    return dict(asOf=as_of, lap=LAP, years=[int(y) for y in seasons], kinds=kinds, seasons=seasons, drivers=career)


def race_steps(obs, fitted, rounds):
    """Ratings just before and just after each race, for the post-race debrief.

    Keeps the noise and prior widths of the full fit and adds races one at a time in calendar order. Teammate rows only
    ever compare drivers within one race, so each race adds its own block to the normal equations. Returns, per
    (Year, Race): the teammate calls made beforehand (chance the first driver is quicker, and who was) and each
    driver's season rating before and after, in seconds per lap (+ = quicker).
    """
    if obs is None or obs.empty:
        return {}
    Z, drivers, dy = _design(obs)
    Zw, _ = _within(obs, Z)
    yw, _ = _within(obs, obs["Y"].to_numpy(float))
    k = len(drivers)
    lam = np.r_[np.full(k, fitted["tauSkill"] ** 2), np.full(len(dy), fitted["tauForm"] ** 2)]
    s2 = fitted["sigma"] ** 2
    di = {d: i for i, d in enumerate(drivers)}
    yi = {key: k + j for j, key in enumerate(dy)}
    order = obs.assign(Round=[rounds.get((int(y), r), 0) for y, r in zip(obs["Year"], obs["Race"])])
    keys = order.drop_duplicates(["Year", "Race"]).sort_values(["Year", "Round"])[["Year", "Race"]].itertuples(index=False)
    ZZ, Zy = np.zeros((Z.shape[1],) * 2), np.zeros(Z.shape[1])

    def post():
        cov = np.linalg.inv(ZZ / s2 + np.diag(1 / lam))
        return cov @ Zy / s2, cov

    def season(mean, cov, d, y):
        w = np.zeros(len(mean))
        w[di[d]] = 1
        w[yi[(d, y)]] = 1
        return w

    def rate(mean, cov, w):
        return float(w @ mean), float(np.sqrt(max(w @ cov @ w, 0)))

    out = {}
    yr, rc = obs["Year"].to_numpy(), obs["Race"].to_numpy()
    for y, race in keys:
        rows = np.where((yr == y) & (rc == race))[0]
        before = post()
        ZZ += Zw[rows].T @ Zw[rows]
        Zy += Zw[rows].T @ yw[rows]
        after = post()
        here = obs.iloc[rows]
        moves = {}
        for d in here["Driver"].unique():
            w = season(*before, d, int(y))
            (mb, _), (ma, _) = rate(*before, w), rate(*after, w)
            moves[d] = [round(float(_sec(mb)), 3), round(float(_sec(ma)), 3)]
        calls = []
        for _, g in here.groupby("Team"):
            if len(g) != 2:
                continue
            a, b = g.sort_values("Driver").itertuples()
            w = season(*before, a.Driver, int(y)) - season(*before, b.Driver, int(y))
            m, sd = rate(*before, w)
            from math import erf, sqrt
            p = 0.5 * (1 + erf(-m / (sqrt(2) * max(sd, 1e-9))))
            calls.append(dict(a=a.Driver, b=b.Driver, p=round(p, 3), quicker=a.Driver if a.Y < b.Y else b.Driver, gap=round(float(_sec(a.Y - b.Y)), 3)))
        out[(int(y), race)] = dict(calls=calls, moves=moves)
    return out


def debrief_steps(results, state):
    """race_steps for qualifying and race pace: {(Year, Race): {"quali": ..., "race": ...}}."""
    rounds = {(int(y), r): int(n) for y, r, n in results[["Year", "Race", "Round"]].drop_duplicates().itertuples(index=False)}
    out = {}
    for kind, raw, split in (("quali", quali_obs(results), QUALI_SPLIT), ("race", race_obs(state, results), RACE_SPLIT)):
        o = teammate_pairs(raw, split) if len(raw) else raw
        if len(o) < 20:
            continue
        for key, v in race_steps(o.reset_index(drop=True), fit(o), rounds).items():
            out.setdefault(key, {})[kind] = v
    return out
