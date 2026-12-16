from site_export.rivals import finished, passes_between


def lap(order, sc=False, pit=()):
    return {"sc": sc, "cars": [{"d": d, "pos": i + 1, "pit": d in pit, "out": False} for i, d in enumerate(order)]}


def test_classified_statuses():
    assert finished("Finished") and finished("Lapped") and finished("+1 Lap") and finished(None)
    assert not finished("Engine") and not finished("Collision")


def test_on_track_pass_is_counted():
    laps = {1: lap(["A", "B", "C"]), 2: lap(["B", "A", "C"]), 3: lap(["B", "A", "C"])}
    assert passes_between(laps) == {("B", "A"): 1}


def test_pit_stop_and_safety_car_are_not_passes():
    laps = {1: lap(["A", "B"]), 2: lap(["B", "A"], pit=("A",)), 3: lap(["A", "B"], sc=True)}
    assert passes_between(laps) == {}
