import datetime as dt

import pandas as pd

from site_export import pace as pc


def laps_for(n, base, run=8, extra_best=None):
    """out lap, a push lap, a cool-down, then a run of `run` steady laps, then an in lap"""
    rows = [dict(driver_number=n, lap_number=1, lap_duration=None, is_pit_out_lap=True),
            dict(driver_number=n, lap_number=2, lap_duration=extra_best or base - 1.0, is_pit_out_lap=False),
            dict(driver_number=n, lap_number=3, lap_duration=base * 1.3, is_pit_out_lap=False)]
    for i in range(run):
        rows.append(dict(driver_number=n, lap_number=4 + i, lap_duration=base + 0.1 * (i % 3), is_pit_out_lap=False))
    rows.append(dict(driver_number=n, lap_number=4 + run, lap_duration=base * 1.4, is_pit_out_lap=False))
    return rows


def drivers():
    return pd.DataFrame([dict(driver_number=1, name_acronym="AAA", team_name="Alpha"), dict(driver_number=2, name_acronym="BBB", team_name="Alpha"),
                         dict(driver_number=3, name_acronym="CCC", team_name="Bravo")])


def test_driver_pace_finds_best_lap_and_long_run():
    laps = pd.DataFrame(laps_for(1, 90.0) + laps_for(3, 91.0, run=4))
    d = pc.driver_session_pace(laps, drivers()).set_index("Driver")
    assert d.loc["AAA", "BestLap"] == 89.0
    assert d.loc["AAA", "LongRun"] == 90.1 and d.loc["AAA", "RunLaps"] == 8
    # a four-lap run is not a long run
    assert pd.isna(d.loc["CCC", "LongRun"]) and d.loc["CCC", "RunLaps"] == 0
    assert d.loc["AAA", "Team"] == "Alpha" and d.loc["AAA", "Laps"] == 12


def test_cool_down_lap_breaks_a_run():
    rows = laps_for(1, 90.0, run=4)
    rows += [dict(driver_number=1, lap_number=9 + i, lap_duration=90.0, is_pit_out_lap=False) for i in range(4)]
    d = pc.driver_session_pace(pd.DataFrame(rows), drivers())
    assert d["RunLaps"].iloc[0] == 0


def session(key, name, rows):
    d = pc.driver_session_pace(pd.DataFrame(rows), drivers())
    d["SessionKey"], d["SessionName"] = key, name
    return d


def test_summary_gaps_are_percent_off_the_best_team():
    rows = pd.concat([session(1, "Day 1", laps_for(1, 90.0) + laps_for(3, 90.9)), session(2, "Day 2", laps_for(2, 90.0) + laps_for(3, 91.8))])
    s = pc.summarize(rows)
    assert s["sessions"] == ["Day 1", "Day 2"]
    a, b = s["teams"]
    assert a["team"] == "Alpha" and a["best"] == 0 and a["long"] == 0
    assert round(b["long"], 2) == round(((90.9 / 90.0 - 1) * 100 + (91.8 / 90.0 - 1) * 100) / 2, 2)
    assert b["gap"] == (b["best"] + b["long"]) / 2
    # the driver-to-team map from the podium model wins over OpenF1's team names
    s2 = pc.summarize(rows, {"CCC": "Charlie"})
    assert [t["team"] for t in s2["teams"]] == ["Alpha", "Charlie"]


def table():
    rows = []
    for key, name, day, testing in ((10, "Day 1", "2027-02-24", True), (11, "Day 2", "2027-02-25", True), (20, "Practice 1", "2027-03-12", False), (21, "Practice 2", "2027-03-12", False)):
        s = session(key, name, laps_for(1, 90.0) + laps_for(3, 90.5))
        s["Year"], s["DateStart"], s["IsTesting"] = 2027, f"{day}T07:00:00+00:00", testing
        rows.append(s)
    return pd.concat(rows)


CAL = [dict(year=2027, round=1, race="Bahrain Grand Prix", sessions=dict(quali=None, sprint=None, race="2027-03-14T15:00:00Z")),
       dict(year=2027, round=2, race="Saudi Arabian Grand Prix", sessions=dict(quali=None, sprint=None, race="2027-03-21T17:00:00Z"))]


def test_pace_json_stages():
    t = table()
    before = pc.pace_json(t[t["DateStart"] < "2027-02-24"], CAL, dt.date(2027, 2, 1))
    assert before is None
    tested = pc.pace_json(t[t["IsTesting"]], CAL, dt.date(2027, 3, 1))
    assert tested["year"] == 2027 and tested["testing"]["sessions"] == ["Day 1", "Day 2"] and tested["weekend"] is None
    wk = pc.pace_json(t, CAL, dt.date(2027, 3, 13))
    assert wk["weekend"]["round"] == 1 and wk["weekend"]["sessions"] == ["Practice 1", "Practice 2"]
    d = wk["weekend"]["drivers"]
    assert d["AAA"]["last"] == 0 and d["CCC"]["last"] > 0
    assert d["AAA"]["long"] < 0 < d["CCC"]["long"]  # either side of the middle long run
    # the Bahrain practice doesn't carry over to Saudi Arabia
    after = pc.pace_json(t, CAL, dt.date(2027, 3, 15))
    assert after["weekend"] is None and after["testing"] is not None


def test_driver_gaps_use_the_latest_session_and_skip_missing_long_runs():
    row = lambda key, day, d, best, long: dict(SessionKey=key, DateStart=day, Driver=d, BestLap=best, LongRun=long)
    rows = pd.DataFrame([row(1, "2027-03-12", "AAA", 90.0, 95.0), row(1, "2027-03-12", "BBB", 90.9, 95.95), row(1, "2027-03-12", "CCC", 91.8, None),
                         row(2, "2027-03-13", "AAA", 90.0, None), row(2, "2027-03-13", "BBB", 89.1, None)])
    d = pc.driver_gaps(rows)
    assert round(d["AAA"]["last"], 2) == 1.01 and d["BBB"]["last"] == 0
    assert round(d["CCC"]["last"], 2) == 2.0 and d["CCC"]["long"] is None
    assert round(d["BBB"]["long"], 2) == 0.5
