from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from site_export import trackside as T

T0 = datetime(2026, 5, 1, 14, 0, tzinfo=timezone.utc)


def msg(minute, lap, text):
    return dict(date=(T0 + timedelta(minutes=minute)).isoformat(), lap_number=lap, message=text)


def test_an_incident_is_followed_from_first_note_to_verdict():
    rows, deleted = T.incidents([
        msg(1, 3, "FIA STEWARDS: TURN 4 INCIDENT INVOLVING CARS 4 (NOR) AND 81 (PIA) NOTED - CAUSING A COLLISION"),
        msg(2, 4, "FIA STEWARDS: TURN 4 INCIDENT INVOLVING CARS 4 (NOR) AND 81 (PIA) UNDER INVESTIGATION - CAUSING A COLLISION"),
        msg(3, 5, "FIA STEWARDS: TURN 1 INCIDENT INVOLVING CAR 44 (HAM) NOTED - LEAVING THE TRACK AND GAINING AN ADVANTAGE"),
        msg(4, 6, "FIA STEWARDS: 10 SECOND TIME PENALTY FOR CAR 81 (PIA) - CAUSING A COLLISION"),
        msg(5, 7, "FIA STEWARDS: TURN 1 INCIDENT INVOLVING CAR 44 (HAM) REVIEWED NO FURTHER INVESTIGATION - LEAVING THE TRACK AND GAINING AN ADVANTAGE"),
        msg(6, 9, "FIA STEWARDS: PENALTY SERVED - 10 SECOND TIME PENALTY FOR CAR 81 (PIA) - CAUSING A COLLISION"),
        msg(7, 9, "CAR 1 (VER) TIME 1:20.000 DELETED - TRACK LIMITS AT TURN 9 LAP 8 15:20:01"),
        msg(8, 10, "CAR 1 (VER) TIME 1:20.100 DELETED - TRACK LIMITS AT TURN 9 LAP 9 15:21:30"),
    ])
    assert [(r["lap"], r["turn"], r["cars"], r["out"], r["pen"]) for r in rows] == [
        (3, 4, ["NOR", "PIA"], "penalty", {"PIA": "10s"}), (5, 1, ["HAM"], "clear", {})]
    assert rows[0]["why"] == "CAUSING A COLLISION"
    assert deleted == [[9, 2]]


@pytest.mark.parametrize("text,out", [
    ("5 SECOND TIME PENALTY FOR CAR 4 (NOR)", "5s"), ("10 SECOND STOP AND GO PENALTY FOR CAR 4 (NOR)", "10s stop"), ("DRIVE THROUGH PENALTY FOR CAR 4 (NOR)", "drive-through"),
    ("3 PLACE GRID PENALTY FOR CAR 4 (NOR)", "3 places"), ("INCIDENT INVOLVING CAR 4 (NOR) NOTED", None)])
def test_penalties_are_read_from_the_message(text, out):
    assert T.penalty(text) == out


def test_only_ordinary_stops_are_timed():
    who = {1: dict(name_acronym="VER", team_name="Red Bull Racing"), 4: dict(name_acronym="NOR", team_name="McLaren")}
    pit = [dict(driver_number=n, lap_number=lap, stop_duration=s) for n, lap, s in ((1, 20, 2.1), (1, 1, 2.4), (1, 40, 31.0), (1, 45, None), (4, 20, 7.3), (4, 45, 2.6))]
    served = [msg(1, 20, "FIA STEWARDS: PENALTY SERVED - 5 SECOND TIME PENALTY FOR CAR 4 (NOR) - SPEEDING")]
    assert T.stops(pit, served, who) == [["VER", "Red Bull Racing", 20, 2.1], ["NOR", "McLaren", 45, 2.6]]


def lap_of(total, slow=0.0):
    """A lap of a round 5 km track. `slow` seconds are lost evenly over the middle third."""
    third = 5000 / 3
    clock = np.array([0, total / 3, 2 * total / 3 + slow, total + slow])
    dist = lambda t: np.interp(t, np.r_[clock[0] - 5, clock, clock[-1] + 5], np.r_[-5 * third / (total / 3), 0, third, 2 * third, 5000, 5000 + 5 * third / (total / 3)])  # noqa: E731
    stamp = lambda t: (T0 + timedelta(seconds=float(t))).isoformat()  # noqa: E731
    r = 5000 / (2 * np.pi)
    loc = [dict(date=stamp(t), x=10 * (r * np.cos(dist(t) / r) + 2 * r), y=10 * (r * np.sin(dist(t) / r) + 2 * r)) for t in np.arange(-3, clock[-1] + 3, 0.27)]
    car = [dict(date=stamp(t), speed=float((dist(t + 0.05) - dist(t - 0.05)) / 0.1 * 3.6), throttle=99) for t in np.arange(-3, clock[-1] + 3, 0.24)]
    lap = dict(date_start=T0.isoformat(), lap_duration=round(total + slow, 3), **{f"duration_sector_{i + 1}": float(x) for i, x in enumerate(np.diff(clock))})
    return lap, (loc, car)


def test_the_gap_between_two_laps_grows_where_the_time_was_lost():
    (a, ta), (b, tb) = lap_of(80), lap_of(80, slow=0.3)
    a["driver_number"], b["driver_number"] = 1, 4
    p = T.pole([a, b], [ta, tb], {1: dict(name_acronym="VER", team_name="R"), 4: dict(name_acronym="NOR", team_name="M")})
    assert p["who"] == ["VER", "NOR"] and p["sec"] == [0, 0.3, 0]
    gap = np.array(p["gap"])
    third = len(gap) // 3
    assert gap[0] == 0 and gap[-1] == 0.3
    assert abs(gap[third - 5]) <= 0.03 and abs(gap[2 * third + 6] - 0.3) <= 0.03
    assert p["km"] == pytest.approx(5, abs=0.02) and p["fade"] == []


def test_a_lap_with_a_frozen_feed_is_not_drawn():
    (a, ta), (b, tb) = lap_of(80), lap_of(80, slow=0.3)
    for c in tb[1][100:110]:
        c["throttle"] = 104
    a["driver_number"], b["driver_number"] = 1, 4
    assert T.pole([a, b], [ta, tb], {}) is None


def test_slowing_at_full_throttle_is_found():
    t = np.arange(0, 20, 0.25)
    v = np.where(t < 10, 200 + 10 * t, 300 - 4 * (t - 10))
    flat = np.where(t < 15, 99, 0)
    [(i, j)] = T.fading(np.column_stack([t, v, flat]), 20)
    assert i == pytest.approx(10, abs=0.5) and j == pytest.approx(14.5, abs=0.5)
    assert T.fading(np.column_stack([t, 200 + 5 * t, flat]), 20) == []


def test_traffic_finds_the_time_lost_behind_another_car():
    rng = np.random.default_rng(1)
    laps, gaps, stints = [], [], []
    for d in range(1, 13):
        stints.append(dict(driver_number=d, stint_number=1, lap_start=1, lap_end=40))
        at = 0.0
        for n in range(1, 41):
            close = (n + d) % 3 == 0 and d > 1
            t = 90 - 0.03 * n + 0.8 * close + rng.normal(0, 0.05)
            laps.append(dict(driver_number=d, lap_number=n, lap_duration=t, date_start=(T0 + timedelta(seconds=at)).isoformat()))
            gaps += [dict(driver_number=d, date=(T0 + timedelta(seconds=at + 10 * k)).isoformat(), interval=0.6 if close else 5.0) for k in range(9)]
            at += t
    cost, se, n = T.traffic(gaps, laps, stints)
    assert cost == pytest.approx(0.8, abs=0.05) and se < 0.05 and n > 300


def race(**kw):
    return dict(dict(incidents=[], deleted=[], stops=[], traffic=None, pole=None), **kw)


def test_assemble_pools_races_and_leaves_out_what_it_cannot_say():
    stops = [["VER", "Red Bull Racing", 10 + i, 2.0 + i / 10] for i in range(10)]
    recs = {"2024-01": race(traffic=[1.0, 0.1, 400]), "2025-01": race(traffic=[0.6, 0.1, 400], stops=stops), "2025-02": race(stops=[["NOR", "McLaren", 9, 1.9]]),
            "2026-01": race(traffic=[0.2, 0.2, 300], stops=[["NOR", "McLaren", 9, 2.2]])}
    out = T.assemble(recs, {k: "spa" for k in recs}, {"VER": "Max Verstappen"})
    spa = out["traffic.json"]["spa"]
    assert spa["old"]["cost"] == 0.8 and spa["old"]["years"] == [2024, 2025] and spa["new"]["cost"] == 0.2
    assert spa["old"]["lo"] < 0.7 and spa["old"]["hi"] > 0.9
    pits = out["pits.json"]["seasons"]
    assert list(pits) == ["2025"]  # one timed stop is not a season
    assert [t["team"] for t in pits["2025"]["teams"]] == ["Red Bull Racing"] and pits["2025"]["best"][0][:2] == [1.9, "NOR"]


def test_the_build_carries_on_when_openf1_is_down(tmp_path):
    (tmp_path / "index.json").write_text('{"races": [{"slug": "2023-01", "year": 2023, "date": "2023-03-05"}], "calendar": []}')
    T.save({"2023-02": race()}, tmp_path / "kept")

    def down(path):
        raise OSError("no answer")
    assert T.update(tmp_path, folder=tmp_path / "kept", fetch=down) == {"2023-02": race()}


def test_a_driver_without_a_place_does_not_break_the_order():
    lap = lambda n, t: dict(driver_number=n, lap_duration=t, date_start=T0.isoformat(), duration_sector_1=30, duration_sector_2=30, duration_sector_3=t - 60)  # noqa: E731
    result = [dict(position="NC", driver_number=9, duration=None), dict(position=2, driver_number=4, duration=[82.0, 81.0, 80.1]), dict(position=1, driver_number=1, duration=[82.0, 81.0, 80.0])]
    assert [x["driver_number"] for x in T.last_laps(result, [lap(4, 80.1), lap(1, 80.0), lap(9, 90.0)])] == [1, 4]
