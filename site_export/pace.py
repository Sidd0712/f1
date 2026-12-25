"""Car pace from testing and practice laps (OpenF1 /laps and /drivers), for the season-ahead page.

Two numbers per team, both as % slower than the best team:
- best: the team's fastest clean lap against the fastest of anyone (one-lap pace; testing best laps hide fuel and engine modes)
- long: the median of the team's long runs (6+ flowing laps in a row) against the best team's, per session, then the median over sessions
"""

import datetime as dt
import json

import numpy as np
import pandas as pd

RUN_MIN = 6  # laps in a row that count as a long run
FLOW = 1.10  # a lap slower than this times the driver's best breaks a run (cool-down, traffic, pit in)


COMPOUND = {"SOFT": "S", "MEDIUM": "M", "HARD": "H", "INTERMEDIATE": "I", "WET": "W"}


def _stint_of(stints):
    """lap number -> (stint number, compound letter, tyre age on that lap), from OpenF1 /stints rows of one driver"""
    out = {}
    if stints is None or stints.empty:
        return out
    for s in stints.sort_values("stint_number").itertuples():
        a, b = pd.to_numeric(s.lap_start, errors="coerce"), pd.to_numeric(s.lap_end, errors="coerce")
        if pd.isna(a) or pd.isna(b) or b < a:
            continue  # OpenF1 sometimes logs a stint that ends before it starts
        age0 = pd.to_numeric(getattr(s, "tyre_age_at_start", 0), errors="coerce")
        for lap in range(int(a), int(b) + 1):
            out.setdefault(lap, (int(s.stint_number), COMPOUND.get(str(s.compound).upper(), "?"), int(0 if pd.isna(age0) else age0) + lap - int(a)))
    return out


def driver_runs(g, stint_of, best, flow=FLOW, run_min=3):
    """Runs of flowing laps on one set of tyres: [{c: compound, age: tyre age on the first lap, start: lap number, t: [lap times]}].
    A run ends at a slow lap, an out lap, the in lap before it, or a tyre change."""
    dur = pd.to_numeric(g["lap_duration"], errors="coerce").tolist()
    laps = g["lap_number"].astype(int).tolist()
    out_lap = (g["is_pit_out_lap"].fillna(False).astype(bool) if "is_pit_out_lap" in g else pd.Series(False, index=g.index)).tolist()
    in_lap = {lap - 1 for lap, o in zip(laps, out_lap) if o}
    runs, cur = [], None
    for lap, d, o in zip(laps, dur, out_lap):
        st = stint_of.get(lap)
        ok = not o and lap not in in_lap and d == d and d <= best * flow
        if ok and cur and lap == cur["last"] + 1 and (st is None or st[0] == cur["stint"]):
            cur["t"].append(round(float(d), 3))
            cur["last"] = lap
            continue
        if cur and len(cur["t"]) >= run_min:
            runs.append(cur)
        cur = dict(c=st[1] if st else "?", age=st[2] if st else None, start=lap, t=[round(float(d), 3)], stint=st[0] if st else None, last=lap) if ok else None
    if cur and len(cur["t"]) >= run_min:
        runs.append(cur)
    return [{k: r[k] for k in ("c", "age", "start", "t")} for r in runs]


def driver_session_pace(laps, drivers, run_min=RUN_MIN, flow=FLOW, stints=None):
    """One row per driver for one session: BestLap, LongRun (median of long-run medians), RunLaps, Laps; with stints also
    BestCompound and Runs (JSON list of every 3+ lap run, for the fuel-corrected testing pace in site_export/testing.py)."""
    if laps is None or laps.empty:
        return pd.DataFrame(columns=["Driver", "Team", "BestLap", "LongRun", "RunLaps", "Laps", "BestCompound", "Runs"])
    who = drivers.drop_duplicates("driver_number").set_index("driver_number")
    out = []
    for n, g in laps.sort_values(["driver_number", "lap_number"]).groupby("driver_number"):
        dur = pd.to_numeric(g["lap_duration"], errors="coerce")
        out_lap = g["is_pit_out_lap"].fillna(False).astype(bool) if "is_pit_out_lap" in g else pd.Series(False, index=g.index)
        clean = dur.notna() & ~out_lap
        if not clean.any():
            continue
        best = float(dur[clean].min())
        good = clean & (dur <= best * flow)
        runs, cur, last = [], [], None
        for lap, ok, d in zip(g["lap_number"], good, dur):
            if ok and cur and lap == last + 1:
                cur.append(d)
            else:
                if cur:
                    runs.append(cur)
                cur = [d] if ok else []
            last = lap
        if cur:
            runs.append(cur)
        long = [float(np.median(r)) for r in runs if len(r) >= run_min]
        row = dict(Driver=who["name_acronym"].get(n) if "name_acronym" in who else str(n), Team=who["team_name"].get(n) if "team_name" in who else None,
                   BestLap=best, LongRun=float(np.median(long)) if long else None, RunLaps=int(sum(len(r) for r in runs if len(r) >= run_min)), Laps=int(len(g)))
        if stints is not None:
            sof = _stint_of(stints[stints["driver_number"] == n] if not stints.empty else stints)
            best_lap = int(g["lap_number"].iloc[int(np.nanargmin(np.where(clean, dur, np.inf)))])
            row["BestCompound"] = sof.get(best_lap, (None, "?"))[1]
            row["Runs"] = json.dumps(driver_runs(g, sof, best, flow), separators=(",", ":"))
        out.append(row)
    return pd.DataFrame(out)


LONG_MAX = 4.0  # a long run further than this (%) from the session's middle is a different programme, not pace


def driver_gaps(rows):
    """Each driver's own practice pace, {code: {last, long}}, for the call made before qualifying (site/src/season/pace.ts):
    - last: % off the quickest lap of the latest session the driver set a time in
    - long: % off the middle driver's long run, averaged over the sessions where the driver did one; None without a long run
    """
    r = rows[rows["Driver"].notna() & rows["BestLap"].notna()].sort_values("DateStart").copy()
    r["last"] = (r["BestLap"] / r.groupby("SessionKey")["BestLap"].transform("min") - 1) * 100
    r["long"] = (r["LongRun"] / r.groupby("SessionKey")["LongRun"].transform("median") - 1) * 100
    r["long"] = r["long"].where(r["long"].abs() < LONG_MAX)
    out = {}
    for d, g in r.groupby("Driver"):
        long = g["long"].mean()
        out[d] = dict(last=float(g["last"].iloc[-1]), long=None if pd.isna(long) else float(long))
    return out


def summarize(rows, team_of=None):
    """rows: driver-session rows (SessionKey, SessionName, Driver, Team, BestLap, LongRun, RunLaps, Laps) from one test or one weekend."""
    if rows is None or rows.empty:
        return None
    r = rows.copy()
    if team_of:
        r["Team"] = r["Driver"].map(team_of).fillna(r["Team"])
    r = r[r["Team"].notna() & r["BestLap"].notna()]
    if r.empty:
        return None
    top = r["BestLap"].min()
    teams = {}
    for t, g in r.groupby("Team"):
        teams[t] = dict(team=t, best=(g["BestLap"].min() / top - 1) * 100, long=None, laps=int(g["Laps"].sum()), runLaps=int(g["RunLaps"].sum()))
    gaps = {}
    for _, s in r[r["LongRun"].notna()].groupby("SessionKey"):
        per = s.groupby("Team")["LongRun"].min()
        for t, v in per.items():
            gaps.setdefault(t, []).append((v / per.min() - 1) * 100)
    for t, gs in gaps.items():
        teams[t]["long"] = float(np.median(gs))
    for t in teams.values():
        t["gap"] = t["best"] if t["long"] is None else (t["best"] + t["long"]) / 2
    low = min(t["gap"] for t in teams.values())
    for t in teams.values():
        t["gap"] -= low  # the quickest team reads 0
    sessions = r.drop_duplicates("SessionKey").sort_values("SessionKey")["SessionName"].tolist()
    return dict(sessions=sessions, teams=sorted(teams.values(), key=lambda t: t["gap"]))


def _day(s):
    return dt.date.fromisoformat(str(s)[:10])


def _testing(rows, team_of):
    """fuel-corrected testing pace where the table has the runs (site_export/testing.py), else the plain summary"""
    if rows is None or rows.empty:
        return None
    if "Runs" in rows and rows["Runs"].notna().any():
        from site_export import testing as ts

        out = ts.testing_json(rows[rows["Runs"].notna()], team_of)
        if out:
            return out
    return summarize(rows, team_of)


def last_testing(table, results, year, team_of=None):
    """last winter's testing next to how that season went, and next to carrying over the year before's order"""
    from site_export import testing as ts

    if table is None or table.empty:
        return None
    t = table[(table["Year"] == year) & table["IsTesting"].astype(bool)]
    block = _testing(t, team_of)
    if not block:
        return None
    season = ts.season_order(results, year)
    prior = ts.season_order(results, year - 1)
    return dict(year=int(year), testing=block, season=season, prior=prior, check=ts.check(block, season, prior))


def pace_json(table, calendar, today, team_of=None, results=None):
    """pace.json for the site: the ahead season's testing, plus practice for the next race weekend once it has run,
    plus last winter's testing checked against how that season went"""
    if table is None or table.empty or not calendar:
        return None
    ahead = [c for c in calendar if c["sessions"]["race"] and _day(c["sessions"]["race"]) >= today]
    if not ahead:
        return None
    nxt = min(ahead, key=lambda c: (c["year"], c["round"]))
    year = nxt["year"]
    t = table[table["Year"] == year]
    testing = _testing(t[t["IsTesting"].astype(bool)], team_of)
    race_day = _day(nxt["sessions"]["race"])
    days = t["DateStart"].map(_day)
    wk = t[~t["IsTesting"].astype(bool) & (days >= race_day - dt.timedelta(days=4)) & (days <= race_day)]
    weekend = summarize(wk, team_of)
    if weekend:
        weekend["drivers"] = driver_gaps(wk)
    try:
        last = last_testing(table, results, year - 1, team_of)
    except Exception as e:  # never let the look back stop this season's pace
        print("pace: last season's testing check failed:", repr(e))
        last = None
    if testing is None and weekend is None and last is None:
        return None
    return dict(year=year, testing=testing, weekend=dict(year=year, round=nxt["round"], race=nxt["race"], **weekend) if weekend else None, last=last)
