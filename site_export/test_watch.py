from site_export.watch import race_facts, score


def lap(order, sc=False, pit=(), live=None):
    return {"sc": sc, "live": live or [], "cars": [{"d": d, "pos": i + 1, "lead": float(i), "pit": d in pit, "out": False} for i, d in enumerate(order)]}


def test_counts_passes_but_not_pit_stops_or_safety_car_shuffles():
    laps = {n: lap(["A", "B", "C"]) for n in range(1, 12)}
    laps[5] = lap(["A", "C", "B"])            # C passes B on track
    laps[6] = lap(["C", "A", "B"], pit=("A",))  # A stops: not a pass
    laps[7] = lap(["C", "A", "B"])
    laps[8] = lap(["A", "C", "B"], sc=True)   # under the safety car: not counted
    laps.update({n: lap(["A", "C", "B"]) for n in range(9, 12)})
    f = race_facts(laps, grid=["A", "B", "C"])
    assert f["passes"] == 1
    assert f["leadChanges"] == 2
    assert f["periods"] == 1
    assert f["climb"] == 1  # C from third on the grid to second


def test_win_swing_adds_up_moves_in_the_live_win_chances():
    live = lambda a: [{"d": "A", "win": a, "podium": 1}, {"d": "B", "win": 1 - a, "podium": 1}]
    laps = {n: lap(["A", "B"], live=live(0.5 if n % 2 else 0.7)) for n in range(1, 13)}
    assert abs(race_facts(laps)["swing"] - 11 * 0.2) < 1e-9


def test_scores_rank_races_against_each_other_out_of_ten():
    base = {"laps": 50, "leadChanges": 0, "swing": 0.5, "finishGap": 10.0, "periods": 0, "climb": 2}
    s = score({"dull": dict(base, passes=5), "mid": dict(base, passes=30), "wild": dict(base, passes=80, leadChanges=4, periods=2, climb=12)})
    assert s["dull"]["score"] == 1.0 and s["wild"]["score"] == 10.0
    assert s["dull"]["score"] < s["mid"]["score"] < s["wild"]["score"]
    assert set(s["mid"]) == {"score", "passing", "fight", "chaos", "passes", "periods"}
