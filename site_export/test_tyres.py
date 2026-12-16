import numpy as np
import pandas as pd

from site_export import tyres as ty

FUEL, WEAR = 0.06, {"SOFT": 0.10, "MEDIUM": 0.06, "HARD": 0.04}
OFFSET = {"SOFT": 0.0, "MEDIUM": 0.4, "HARD": 0.8}


def fake_state(years=(2023, 2024, 2025), circuits=("Alpha", "Beta", "Gamma"), laps=50, drivers=16, seed=1):
    """Races where lap time = car level - fuel * lap + compound offset + wear * age + noise, with stops at varied laps."""
    rng = np.random.default_rng(seed)
    rows = []
    for y in years:
        for circ in circuits:
            for d in range(drivers):
                level = 90 + rng.normal(0, 0.8)
                stop = int(rng.integers(14, 32))
                plan = [("MEDIUM", 1, stop), ("HARD", stop, laps + 1)] if d % 2 else [("SOFT", 1, stop), ("MEDIUM", stop, laps + 1)]
                for comp, a, b in plan:
                    for lap in range(a, b):
                        age = lap - a + 1
                        t = level - FUEL * lap + OFFSET[comp] + WEAR[comp] * age + rng.normal(0, 0.15)
                        rows.append(dict(Year=y, Race=f"{circ} GP", Circuit=circ, Driver=f"D{d}", LapNumber=lap, Compound=comp, TyreLife=age,
                                         HasPit=int(lap == a and a > 1), SC=False, VSC=False, LapTime=t + (20 if lap == a and a > 1 else 0)))
    return pd.DataFrame(rows)


def test_racing_laps_drop_pit_laps_and_safety_cars():
    s = fake_state(years=(2023,), circuits=("Alpha",))
    s.loc[s["LapNumber"].between(20, 22), "SC"] = True
    d = ty.racing_laps(s)
    assert not d["LapNumber"].between(20, 23).any()  # safety car laps and the restart lap
    assert (d["LapNumber"] > 1).all()
    assert d["LapTime"].max() < 100  # the slow out-laps are gone
    assert set(d["C"]) == {"S", "M", "H"}


def test_wet_races_are_left_out():
    s = fake_state(years=(2023,), circuits=("Alpha",))
    s.loc[s["Driver"].isin(["D0", "D1", "D2"]), "Compound"] = "INTERMEDIATE"
    assert ty.racing_laps(s).empty


def test_fit_separates_fuel_from_wear():
    d = ty.racing_laps(fake_state())
    m = ty.fit(d)
    b = m["circuits"]["Alpha"]
    assert abs(-b[0] - FUEL) < 0.01
    for i, c in enumerate(["SOFT", "MEDIUM", "HARD"]):
        assert abs(ty.tyre_effect(b, "SMH"[i], 20) - 20 * WEAR[c]) < 0.25
    assert abs(b[1] - 0.4) < 0.15 and abs(b[2] - 0.8) < 0.15


def test_walk_forward_only_uses_earlier_seasons_and_ships_when_better():
    d = ty.racing_laps(fake_state())
    p = ty.backtest(d)
    assert set(p["Year"]) == {2024, 2025}
    e = ty.evaluate(p)
    assert e["mae"]["Model"] < e["mae"]["Line"] < e["mae"]["Flat"]
    assert e["ships"] and e["ci"][1] < 0


def test_build_gives_the_site_curves_and_the_check():
    t = ty.build(fake_state())
    a = t["circuits"]["Alpha"]
    assert set(a["compounds"]) == {"S", "M", "H"}
    s = a["compounds"]["S"]
    assert s["curve"][0][0] == 1 and s["curve"][-1][0] <= s["maxAge"]
    assert abs(s["perLap"] - WEAR["SOFT"]) < 0.02
    assert t["ships"] and t["check"]["withinStint"]["mae"]["Model"] <= t["check"]["withinStint"]["mae"]["Flat"]


def test_no_lap_times_no_model():
    assert ty.build(fake_state().drop(columns=["LapTime"])) is None
    assert ty.build(pd.DataFrame()) is None
