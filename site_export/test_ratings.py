import numpy as np
import pandas as pd

from site_export import ratings as rt

SKILL = {"AAA": -0.4, "BBB": 0.0, "CCC": 0.3, "DDD": 0.1, "EEE": -0.1, "FFF": 0.2}  # % off: lower is quicker
TEAMS = {2020: {"Fast": ["AAA", "BBB"], "Mid": ["CCC", "DDD"], "Slow": ["EEE", "FFF"]},
         2021: {"Fast": ["AAA", "CCC"], "Mid": ["BBB", "EEE"], "Slow": ["DDD", "FFF"]},
         2022: {"Fast": ["BBB", "DDD"], "Mid": ["AAA", "FFF"], "Slow": ["CCC", "EEE"]}}
CAR = {"Fast": 0.0, "Mid": 0.8, "Slow": 1.6}


def results(noise=0.05, seed=1):
    rng = np.random.default_rng(seed)
    rows = []
    for y, teams in TEAMS.items():
        for rnd in range(1, 13):
            for team, ds in teams.items():
                for d in ds:
                    rows.append(dict(Year=y, Round=rnd, Race=f"R{rnd}", Driver=d, FullName=d.title(), TeamKey=team,
                                     QualiGapPct=CAR[team] + SKILL[d] + 0.5 + rng.normal(0, noise)))
    return pd.DataFrame(rows)


def laps(res, noise=0.3, seed=2):
    rng = np.random.default_rng(seed)
    rows = []
    for r in res.itertuples():
        for lap in range(1, 31):
            rows.append(dict(Year=r.Year, Race=r.Race, Driver=r.Driver, LapNumber=lap, HasPit=int(lap == 15), SC=lap in (20, 21), VSC=False,
                             LapTime=90 * (1 + (CAR[r.TeamKey] + SKILL[r.Driver]) / 100) - 0.05 * lap + rng.normal(0, noise)))
    return pd.DataFrame(rows)


def test_recovers_driver_order_across_cars():
    j = rt.ratings_json(results(), None)
    rows = j["seasons"]["2022"]
    # in 2022 EEE drives the slowest car but is the second quickest driver: the rating must see through the car
    assert [r["code"] for r in rows] == ["AAA", "EEE", "BBB", "DDD", "FFF", "CCC"]
    eee = next(r for r in rows if r["code"] == "EEE")
    assert eee["carRank"] == 3 and eee["cars"] == 3
    assert eee["quali"]["m"] > 0 and eee["quali"]["sd"] > 0  # seconds per lap quicker than average, with a spread
    # the true AAA-CCC gap is 0.7% = 0.63 s on a 90 s lap; shrinkage pulls it in a little
    gap = rows[0]["overall"]["m"] - rows[-1]["overall"]["m"]
    assert 0.45 < gap < 0.65


def test_race_pace_from_laps_skips_pit_and_safety_car_laps():
    res = results()
    st = laps(res)
    st.loc[(st["LapNumber"] == 20), "LapTime"] += 30  # a safety car lap must not count
    o = rt.race_obs(st, res)
    assert len(o) == len(res)
    assert o["Laps"].max() == 30 - 1 - 2 - 2 - 1  # minus lap 1, two SC laps + restart, pit in + out
    j = rt.ratings_json(res, st)
    assert "race" in j["kinds"]
    top = j["seasons"]["2021"][0]
    assert top["code"] == "AAA" and "race" in top


def test_teammate_spread_filter_drops_broken_sessions():
    res = results()
    res.loc[(res["Driver"] == "BBB") & (res["Round"] == 3), "QualiGapPct"] += 4  # a lap that never happened
    o = rt.teammate_pairs(rt.quali_obs(res), rt.QUALI_SPLIT)
    assert not ((o["Race"] == "R3") & (o["Team"].isin(["Fast", "Mid", "Slow"])) & (o["Driver"] == "BBB")).any()


def test_head_to_head_and_backtest():
    j = rt.ratings_json(results(noise=0.15), None)
    aaa = next(r for r in j["seasons"]["2020"] if r["code"] == "AAA")
    mate = aaa["quali"]["mate"]
    assert mate["code"] == "BBB" and mate["won"] + mate["lost"] == 12 and mate["won"] > mate["lost"]
    check = j["kinds"]["quali"]["check"]
    assert check["called"] > 0 and check["rate"] > 0.6


def test_nothing_to_fit():
    assert rt.ratings_json(results().assign(QualiGapPct=np.nan), None) is None


def test_old_lap_state_without_lap_times_still_rates_qualifying():
    res = results()
    j = rt.ratings_json(res, laps(res).drop(columns=["LapTime"]))
    assert list(j["kinds"]) == ["quali"]
