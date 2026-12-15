"""Car pace from testing and practice laps (OpenF1 /laps and /drivers), for the season-ahead page.

Two numbers per team, both as % slower than the best team:
- best: the team's fastest clean lap against the fastest of anyone (one-lap pace; testing best laps hide fuel and engine modes)
- long: the median of the team's long runs (6+ flowing laps in a row) against the best team's, per session, then the median over sessions
"""

import datetime as dt

import numpy as np
import pandas as pd

RUN_MIN = 6  # laps in a row that count as a long run
FLOW = 1.10  # a lap slower than this times the driver's best breaks a run (cool-down, traffic, pit in)


def driver_session_pace(laps, drivers, run_min=RUN_MIN, flow=FLOW):
    """One row per driver for one session: BestLap, LongRun (median of long-run medians), RunLaps, Laps."""
    if laps is None or laps.empty:
        return pd.DataFrame(columns=["Driver", "Team", "BestLap", "LongRun", "RunLaps", "Laps"])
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
        out.append(dict(Driver=who["name_acronym"].get(n) if "name_acronym" in who else str(n), Team=who["team_name"].get(n) if "team_name" in who else None,
                        BestLap=best, LongRun=float(np.median(long)) if long else None, RunLaps=int(sum(len(r) for r in runs if len(r) >= run_min)), Laps=int(len(g))))
    return pd.DataFrame(out)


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


def pace_json(table, calendar, today, team_of=None):
    """pace.json for the site: the ahead season's testing, plus practice for the next race weekend once it has run."""
    if table is None or table.empty or not calendar:
        return None
    ahead = [c for c in calendar if c["sessions"]["race"] and _day(c["sessions"]["race"]) >= today]
    if not ahead:
        return None
    nxt = min(ahead, key=lambda c: (c["year"], c["round"]))
    year = nxt["year"]
    t = table[table["Year"] == year]
    testing = summarize(t[t["IsTesting"].astype(bool)], team_of)
    race_day = _day(nxt["sessions"]["race"])
    days = t["DateStart"].map(_day)
    wk = t[~t["IsTesting"].astype(bool) & (days >= race_day - dt.timedelta(days=4)) & (days <= race_day)]
    weekend = summarize(wk, team_of)
    if testing is None and weekend is None:
        return None
    return dict(year=year, testing=testing, weekend=dict(year=year, round=nxt["round"], race=nxt["race"], **weekend) if weekend else None)
