from site_export.pitloss import check_race, stop_losses


def lap(cars, sc=False):
    return {"sc": sc, "cars": [{"d": d, "pos": p, "lead": l, "pit": pit, "out": False} for d, p, l, pit in cars]}


def race(stop_at=10, loss=22.0, n=20):
    """Leader A laps steady; B sits 5 s back and loses `loss` over its in- and out-laps; C is 15 s back."""
    laps = {}
    for k in range(1, n + 1):
        b = 5.0 + (loss if k >= stop_at else 0.0)
        order = sorted([("A", 0.0), ("B", b), ("C", 15.0)], key=lambda x: x[1])
        laps[k] = lap([(d, i + 1, l, d == "B" and k == stop_at) for i, (d, l) in enumerate(order)])
    return laps


def test_stop_loss_is_measured_against_own_pace():
    green, sc = stop_losses(race(loss=22.0))
    assert sc == []
    assert len(green) == 1 and abs(green[0] - 22.0) < 1e-6


def test_stops_under_safety_car_are_kept_apart():
    laps = race(loss=12.0)
    laps[10]["sc"] = True
    green, sc = stop_losses(laps)
    assert green == [] and len(sc) == 1


def test_check_counts_how_far_the_call_was_out():
    # B comes out behind C (5 + 22 = 27 > 15): the call says P3 and it was P3
    assert check_race(race(loss=22.0), 22.0) == [(False, 0)]
    # with a much cheaper stop assumed, the call says P2: one place out
    assert check_race(race(loss=22.0), 5.0) == [(False, 1)]
