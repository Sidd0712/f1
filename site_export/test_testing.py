import datetime as dt
import json
from pathlib import Path

import numpy as np
import pandas as pd

from site_export import pace as pc
from site_export import testing as ts

FIXTURE = Path(__file__).parent / "testdata" / "testing_2026.csv.gz"


def test_runs_split_on_tyres_out_laps_and_in_laps():
    laps = pd.DataFrame([dict(driver_number=1, lap_number=i, lap_duration=d, is_pit_out_lap=o) for i, d, o in [
        (1, None, True), (2, 95.0, False), (3, 95.1, False), (4, 95.2, False), (5, 95.3, False),  # four laps on mediums
        (6, 95.0, False), (7, 95.1, False), (8, 95.2, False), (9, 120.0, False),  # softs from lap 6, then an in lap
        (10, None, True), (11, 96.0, False), (12, 96.1, False), (13, 96.2, False), (14, 98.0, False), (15, None, True)]])
    stints = pd.DataFrame([dict(driver_number=1, stint_number=1, compound="MEDIUM", lap_start=1, lap_end=5, tyre_age_at_start=2),
                           dict(driver_number=1, stint_number=2, compound="SOFT", lap_start=6, lap_end=9, tyre_age_at_start=0),
                           dict(driver_number=1, stint_number=3, compound="HARD", lap_start=10, lap_end=15, tyre_age_at_start=0),
                           dict(driver_number=1, stint_number=4, compound="HARD", lap_start=9, lap_end=3, tyre_age_at_start=0)])  # OpenF1 junk row
    drivers = pd.DataFrame([dict(driver_number=1, name_acronym="AAA", team_name="Alpha")])
    row = pc.driver_session_pace(laps, drivers, stints=stints).iloc[0]
    runs = json.loads(row["Runs"])
    assert [(r["c"], r["age"], r["start"], len(r["t"])) for r in runs] == [("M", 3, 2, 4), ("S", 0, 6, 3), ("H", 1, 11, 3)]
    # lap 9 and lap 14 come before out laps: in laps, never part of a run
    assert row["BestCompound"] == "M"


def synth(gap=0.5, days=2, seed=1):
    """two teams on the same run plans, Bravo `gap` s a lap slower; long runs of different lengths so fuel matters"""
    rng = np.random.default_rng(seed)
    rows = []
    for d in range(days):
        for team, drv, extra in (("Alpha", "AAA", 0.0), ("Bravo", "BBB", gap)):
            runs = []
            for n, c, off in ((15, "H", 0.35), (6, "M", 0.0), (10, "M", 0.0)):
                k = np.arange(n)
                t = 92 + extra + off + 0.3 * d + ts.FUEL_S_PER_LAP * (n - k) + 0.08 * k + rng.normal(0, 0.05, n)
                runs.append(dict(c=c, age=0, start=1, t=[round(float(x), 3) for x in t]))
            rows.append(dict(Driver=drv, Team=team, BestLap=91 + extra, BestCompound="S", Laps=40, Runs=json.dumps(runs), SessionKey=10 + d,
                             SessionName=f"Day {d + 1}", DateStart=f"2027-02-2{4 + d}T07:00:00", MeetingKey=1, Year=2027, IsTesting=True))
    return pd.DataFrame(rows)


def test_fit_recovers_the_car_gap_through_fuel_and_wear():
    f = ts.fit(synth(0.5))
    assert abs((f["teams"]["Bravo"]["pace"] - f["teams"]["Alpha"]["pace"]) - 0.5) < 0.05
    assert abs(f["wear"]["M"] - 0.08) < 0.03
    assert abs(f["day"][11] - 0.3) < 0.05
    assert f["teams"]["Alpha"]["sd"] < 0.2


def test_uncorrected_runs_would_mislead():
    # Alpha does a 20-lap race run, Bravo a 5-lap one: raw medians say Bravo, fuel says equal
    def run(n):
        k = np.arange(n)
        return dict(c="M", age=0, start=1, t=[round(float(92 + ts.FUEL_S_PER_LAP * (n - x)), 3) for x in k])
    rows = pd.DataFrame([dict(Driver="AAA", Team="Alpha", BestLap=91, BestCompound="S", Laps=30, Runs=json.dumps([run(20), run(6)]), SessionKey=1, SessionName="Day 1",
                              DateStart="2027-02-24", MeetingKey=1),
                         dict(Driver="BBB", Team="Bravo", BestLap=91, BestCompound="S", Laps=30, Runs=json.dumps([run(5), run(6)]), SessionKey=1, SessionName="Day 1",
                              DateStart="2027-02-24", MeetingKey=1)])
    f = ts.fit(rows)
    assert abs(f["teams"]["Alpha"]["pace"] - f["teams"]["Bravo"]["pace"]) < 0.02


def test_testing_json_shape():
    j = ts.testing_json(synth(0.5, days=3))
    assert j["method"] == "fuel" and j["sessions"] == ["Day 1", "Day 2", "Day 3"]
    a, b = j["teams"]
    assert a["team"] == "Alpha" and a["longS"] == 0 and round(b["longS"], 1) == 0.5
    assert a["daily"] == [40, 40, 40] and b["gap"] > a["gap"] == 0
    assert j["example"]["team"] == "Alpha" and len(j["example"]["raw"]) == 15 and j["example"]["corrected"][0] < j["example"]["raw"][0]


def fixture():
    return pd.read_csv(FIXTURE)


def test_2026_testing_reads_like_2026():
    """the real 2026 Bahrain tests (OpenF1): Mercedes quickest on long runs, Aston Martin slowest with the least running"""
    j = ts.testing_json(fixture())
    assert j["sessions"][0] == "Test 1 · Day 1" and len(j["sessions"]) == 6
    order = [t["team"] for t in j["teams"]]
    assert order[0] == "Mercedes" and order[-1] == "Aston Martin"
    assert set(order[:4]) == {"Mercedes", "Ferrari", "McLaren", "Red Bull Racing"}
    am = j["teams"][-1]
    assert am["longSd"] == max(t["longSd"] for t in j["teams"])  # fewest long runs, widest range
    assert j["compound"]["S"] < 0 < j["compound"]["H"] and j["wear"]["S"] > j["wear"]["H"]


def season_results():
    gaps = {"Mercedes": 0.0, "Ferrari": 0.36, "McLaren": 0.43, "Red Bull Racing": 0.45, "Racing Bulls": 1.33, "Alpine": 1.46, "Audi": 1.54, "Haas F1 Team": 2.19,
            "Williams": 2.51, "Aston Martin": 3.74, "Cadillac": 3.85}
    prior = {"McLaren": 0.0, "Red Bull Racing": 0.26, "Mercedes": 0.37, "Ferrari": 0.51, "Racing Bulls": 0.92, "Williams": 0.93, "Aston Martin": 1.04,
             "Haas F1 Team": 1.24, "Alpine": 1.25, "Audi": 1.38}
    rows = [dict(Year=y, Round=r, TeamKey=t, Driver=t[:3], QualiGapPct=g) for y, src in ((2026, gaps), (2025, prior)) for r in range(1, 7) for t, g in src.items()]
    return pd.DataFrame(rows)


def test_last_winter_is_checked_against_its_season():
    cal = [dict(year=2027, round=1, race="Bahrain Grand Prix", sessions=dict(quali=None, sprint=None, race="2027-03-14T15:00:00Z"))]
    j = pc.pace_json(fixture(), cal, dt.date(2026, 12, 16), results=season_results())
    assert j["year"] == 2027 and j["testing"] is None and j["weekend"] is None
    last = j["last"]
    assert last["year"] == 2026 and last["season"]["races"] == 6 and last["prior"]["year"] == 2025
    # testing called 2026 better than carrying 2025 over: that's the case for using it
    assert last["check"]["testing"]["rank"] > 0.85 > last["check"]["prior"]["rank"]
    assert last["check"]["testing"]["mae"] < last["check"]["prior"]["mae"]


def test_old_rows_without_runs_fall_back_to_the_plain_summary():
    rows = fixture().drop(columns=["Runs", "BestCompound"])
    block = pc._testing(rows, None)
    assert "method" not in block and block["teams"][0]["gap"] == 0
