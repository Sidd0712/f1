import json
import shutil
from pathlib import Path

import numpy as np

from live.engine import LiveRace, ReplaySource
from live.test_features import prior, toy

MODELS = Path(__file__).resolve().parent / "testdata" / "livemodels"  # small stand-ins, see testdata/make_livemodels.py


def race():
    laps = toy(8)
    laps["Compound"], laps["HasPit"] = "MEDIUM", 0
    return LiveRace(2025, "Toy GP", 50, prior(), MODELS), laps


def test_one_state_per_lap_and_sums():
    lr, laps = race()
    states = []
    for frame in ReplaySource(laps).frames():
        states += lr.update(frame)
    states += lr.finish()
    assert [s["lap"] for s in states] == list(range(1, 9))
    for s in states:
        pod = sum(x["podium"] for x in s["live"])
        win = sum(x["win"] for x in s["live"])
        assert abs(pod - 3) < 1e-3 and abs(win - 1) < 1e-3
        assert s["cars"][0]["pos"] == 1 and s["cars"][0]["gap"] is None


def test_json_has_no_nan():
    lr, laps = race()
    for frame in ReplaySource(laps).frames():
        lr.update(frame)
    out = lr.snapshot()
    assert "NaN" not in json.dumps(out) and out["laps"]


def test_driver_missing_twice_is_out():
    lr, laps = race()
    laps = laps[~((laps.Driver == "DDD") & (laps.LapNumber >= 5))]
    for frame in ReplaySource(laps).frames():
        lr.update(frame)
    last = lr.snapshot()["laps"][str(7)]
    ddd = [c for c in last["cars"] if c["d"] == "DDD"]
    assert ddd and ddd[0]["out"] is True


def staggered_frames(laps, behind="DDD", lag=2):
    # leader at lap n while one car is `lag` laps behind on track, as in a real session
    top = int(laps.LapNumber.max())
    for n in range(1, top + lag + 1):
        yield laps[((laps.Driver != behind) & (laps.LapNumber <= n)) | ((laps.Driver == behind) & (laps.LapNumber <= n - lag))]


def test_lapped_car_is_not_marked_out_and_does_not_hold_laps():
    lr, laps = race()
    laps.loc[laps.Driver == "DDD", "Time"] += 2 * 90.0
    shown = []
    for frame in staggered_frames(laps):
        lr.update(frame)
        shown.append(max(lr.states) if lr.states else 0)
    snap = lr.snapshot()["laps"]
    for n in range(1, 8):
        ddd = [c for c in snap[str(n)]["cars"] if c["d"] == "DDD"]
        assert ddd and not ddd[0]["out"], n
    assert shown[5] >= 5


def test_half_the_field_lapped_still_shows_every_lap():
    lr, laps = race()
    slow = laps.Driver.isin(["CCC", "DDD"])
    laps.loc[slow, "Time"] += 2 * 90.0
    for n in range(1, 11):
        lr.update(laps[(~slow & (laps.LapNumber <= n)) | (slow & (laps.LapNumber <= n - 2))])
    assert sorted(lr.states) == list(range(1, 9))


def test_lapped_cars_keep_position_and_gap():
    lr, laps = race()
    slow = laps.Driver.isin(["CCC", "DDD"])
    laps.loc[slow, "Time"] += 2 * 90.0
    for n in range(1, 11):
        lr.update(laps[(~slow & (laps.LapNumber <= n)) | (slow & (laps.LapNumber <= n - 2))])
    cars = {c["d"]: c for c in lr.states[6]["cars"]}
    assert [cars[d]["pos"] for d in ["AAA", "BBB", "CCC", "DDD"]] == [1, 2, 3, 4]
    assert abs(cars["CCC"]["gap"] - 185.0) < 1e-6 and abs(cars["DDD"]["gap"] - 9.0) < 1e-6
    assert not cars["CCC"]["out"] and cars["DDD"]["lead"] > cars["CCC"]["lead"] > 180


def test_retired_lapped_car_drops_out_of_the_order():
    lr, laps = race()
    slow = laps.Driver.isin(["CCC", "DDD"])
    laps.loc[slow, "Time"] += 2 * 90.0
    laps = laps[~((laps.Driver == "DDD") & (laps.LapNumber > 2))]
    slow = laps.Driver.isin(["CCC", "DDD"])
    for n in range(1, 11):
        lr.update(laps[(~slow & (laps.LapNumber <= n)) | (slow & (laps.LapNumber <= n - 2))])
    cars = {c["d"]: c for c in lr.states[8]["cars"]}
    assert cars["CCC"]["pos"] == 3 and cars["DDD"]["pos"] is None and cars["DDD"]["out"]


def test_final_lap_emitted_when_leader_reaches_race_distance():
    lr, laps = race()
    lr.race_laps = 8
    for frame in ReplaySource(laps).frames():
        lr.update(frame)
    assert "8" in lr.snapshot()["laps"]


def test_final_lap_fills_in_as_cars_cross_the_line():
    lr, laps = race()
    lr.race_laps = 8
    for n in range(1, 8):
        lr.update(laps[laps.LapNumber <= n])
    order = ["AAA", "BBB", "CCC", "DDD"]
    for i in range(1, 5):
        lr.update(laps[(laps.LapNumber <= 7) | ((laps.LapNumber == 8) & laps.Driver.isin(order[:i]))])
        assert 8 in lr.states, i
    assert sorted(c["d"] for c in lr.states[8]["cars"] if c["pos"]) == order


def run_all(lr, laps):
    out = []
    for frame in ReplaySource(laps).frames():
        out += lr.update(frame)
    return out + lr.finish()


def test_states_carry_cards():
    laps = toy(12)
    laps["Compound"], laps["HasPit"] = "MEDIUM", 0
    last = run_all(LiveRace(2025, "Toy GP", 50, prior(), MODELS), laps)[-1]
    assert last["paused"] is False and "tally" in last
    assert any(c["c"] == "BBB" and c["a"] == "AAA" and c["kind"] in ("catch", "pass") for c in last["cards"])


def test_no_model_file_no_cards(tmp_path):
    for f in MODELS.glob("*.json"):
        if f.name != "battle_hazard.json":
            shutil.copy(f, tmp_path / f.name)
    laps = toy(12)
    laps["Compound"], laps["HasPit"] = "MEDIUM", 0
    states = run_all(LiveRace(2025, "Toy GP", 50, prior(), tmp_path), laps)
    assert all("cards" not in s for s in states) and all("battles" in s for s in states)


def test_missing_tyre_age_stays_none():
    laps = toy(8)
    laps["Compound"], laps["HasPit"] = "MEDIUM", 0
    laps.loc[(laps.Driver == "BBB") & (laps.LapNumber == 6), "TyreLife"] = np.nan
    states = run_all(LiveRace(2025, "Toy GP", 50, prior(), MODELS), laps)
    car = next(c for c in states[5]["cars"] if c["d"] == "BBB")
    assert states[5]["lap"] == 6 and car["age"] is None
