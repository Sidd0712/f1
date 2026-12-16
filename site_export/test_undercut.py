from site_export.undercut import duels


def lap(rows, sc=False):
    """rows: (driver, gap to leader, pitted this lap)"""
    order = sorted(rows, key=lambda r: r[1])
    return {"sc": sc, "cars": [{"d": d, "pos": i + 1, "lead": g, "pit": p, "out": False} for i, (d, g, p) in enumerate(order)]}


def race(b_stop_gain):
    """A leads B by 2 s. B stops on lap 10 (out-lap), A two laps later; B gains b_stop_gain on its fresh tyres."""
    laps = {}
    for n in range(1, 21):
        a, b = 10.0, 12.0
        if n >= 10:
            b += 22 - b_stop_gain * min(n - 9, 3) / 3
        if n >= 12:
            a += 22
        laps[n] = lap([("L", 0.0, False), ("A", a, n == 12), ("B", b, n == 10)])
    return laps


def test_undercut_that_works():
    (x,) = duels(race(b_stop_gain=4.0))
    assert (x["a"], x["d"], x["how"], x["first"], x["second"]) == ("B", "A", "undercut", 10, 12)
    assert x["worked"] and x["before"] == 2.0 and x["after"] > 0


def test_undercut_that_fails():
    (x,) = duels(race(b_stop_gain=1.0))
    assert not x["worked"] and x["after"] < 0


def test_far_apart_cars_are_not_a_duel():
    laps = race(4.0)
    for st in laps.values():
        for c in st["cars"]:
            if c["d"] == "B":
                c["lead"] += 10
    assert duels(laps) == []


def test_safety_car_between_stops_is_flagged():
    laps = race(4.0)
    laps[11]["sc"] = True
    assert duels(laps)[0]["sc"] is True
