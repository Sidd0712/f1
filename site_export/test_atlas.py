import json

from site_export import atlas
from site_export.atlas import build, circuit_guide, race_facts
from site_export.rivals import passes_between, timed


def lap(order, sc=False, pit=()):
    return {"sc": sc, "cars": [{"d": d, "pos": i + 1, "pit": d in pit, "out": False} for i, d in enumerate(order)]}


FINISH = [dict(code=c, pos=i + 1, status="Finished", points=p) for i, (c, p) in enumerate([("B", 25), ("A", 18), ("C", 15)])] + [dict(code="D", pos=4, status="Engine", points=0)]


def test_lap_one_places_ignore_cars_that_never_came_round():
    # D starts second and is gone before lap 1 ends: A and C haven't "gained" from it
    f = race_facts(["A", "D", "B", "C"], {1: lap(["A", "C", "B"])}, [])
    assert f["start"] == {"A": 0, "B": -1, "C": 1}


def test_race_facts_count_passes_leads_and_finishers():
    laps = {1: lap(["A", "B", "C", "D"]), 2: lap(["B", "A", "C", "D"]), 3: lap(["B", "A", "C"], sc=True)}
    f = race_facts(["A", "B", "C", "D"], laps, FINISH)
    assert (f["passes"], f["changes"], f["sc"]) == (1, 1, True)
    assert (f["made"]["B"], f["lost"]["A"], f["led"]["B"]) == (1, 1, 2)
    assert f["end"] == {"B": 1, "A": 2, "C": 3}


def test_circuit_guide_puts_the_winner_on_a_grid_slot():
    f = race_facts(["A", "B", "C", "D"], {1: lap(["A", "B", "C", "D"])}, FINISH)
    g = circuit_guide([(dict(slug="2026-01", year=2026, round=1), f)])
    assert g["races"][0] == dict(slug="2026-01", winner="B", grid=2, passes=0, changes=0, sc=False)
    assert g["slots"][1] == [1, 1, 1, 1]
    assert g["slots"][3] == [1, 0, 0, None]


def test_build_lines_up_a_driver_who_missed_a_race(tmp_path):
    races = [dict(slug=f"2026-0{n}", year=2026, round=n, race=f"R{n} Grand Prix", circuit="X", hasLaps=True) for n in (1, 2)]
    (tmp_path / "index.json").write_text(json.dumps(dict(races=races)))
    for r, codes in zip(races, (["A", "B"], ["B"])):
        d = tmp_path / "races" / r["slug"]
        d.mkdir(parents=True)
        (d / "meta.json").write_text(json.dumps(dict(grid=codes, drivers=[dict(code=c, name=c, team="T", color="#FFFFFF") for c in codes])))
        (d / "result.json").write_text(json.dumps(dict(finish=[dict(code=c, pos=i + 1, status="Finished", points=25 - 7 * i) for i, c in enumerate(codes)])))
        (d / "laps-final.json").write_text(json.dumps(dict(laps={"1": lap(codes)})))
    circuits, craft, seasons = build(tmp_path)
    s = seasons["2026"]
    assert s["races"] == [["2026-01", "R1"], ["2026-02", "R2"]]
    assert s["drivers"]["A"]["pos"] == [1, None] and s["drivers"]["A"]["pts"] == [25, 0]
    assert s["drivers"]["B"]["pos"] == [2, 1]
    assert craft["2026"]["B"]["races"] == 2 and len(circuits["X"]["races"]) == 2


def test_a_red_flag_lap_with_half_the_field_missing_is_not_a_flurry_of_passes():
    a = list("ABCDEFGHIJKLMNOP")
    laps = {1: lap(a), 2: lap(a), 3: lap(a[8:] + a[:8]), 4: lap(a[8:]), 5: lap(a), 6: lap(["B", "A"] + a[2:])}
    assert passes_between(laps) != {("B", "A"): 1}
    assert sorted(timed(laps)) == [1, 2, 5, 6]
    assert passes_between(timed(laps)) == {("B", "A"): 1}


def test_a_retirement_is_worth_what_that_place_usually_scores(tmp_path):
    def race(slug, finish, laps):
        d = tmp_path / "races" / slug
        d.mkdir(parents=True)
        (d / "meta.json").write_text(json.dumps(dict(grid=["A", "B"], laps=2, drivers=[dict(code=c, name=c, team="T", color="#fff") for c in "AB"])))
        (d / "result.json").write_text(json.dumps(dict(finish=finish)))
        (d / "laps-0.json").write_text(json.dumps(dict(laps=laps)))

    done = lambda c, p, pts: dict(code=c, pos=p, status="Finished", points=pts)  # noqa: E731
    race("2026-01", [done("A", 1, 25), done("B", 2, 18)], {"0": lap(["A", "B"]), "1": lap(["A", "B"]), "2": lap(["A", "B"])})
    race("2026-02", [done("B", 1, 25), dict(code="A", pos=2, status="Engine", points=0)], {"0": lap(["A", "B"]), "1": lap(["A", "B"]), "2": lap(["B"])})
    race("2026-03", [done("B", 1, 25), dict(code="A", pos=None, status="Disqualified", points=0)], {"0": lap(["A", "B"]), "1": lap(["A", "B"]), "2": lap(["A", "B"])})
    (tmp_path / "index.json").write_text(json.dumps(dict(races=[dict(slug=f"2026-0{n}", year=2026, round=n, race="X Grand Prix", circuit="C", hasLaps=True) for n in (1, 2, 3)])))
    s = build(tmp_path)[2]["2026"]["drivers"]
    # leading at half distance is worth 25 on this evidence; a disqualification isn't bad luck
    assert s["A"]["back"] == [0, 25.0, 0]
    assert "back" not in s["B"]


def test_an_export_from_before_retirement_costs_is_built_again(tmp_path):
    for f in atlas.FILES:
        (tmp_path / f).write_text("{}")
    season = {"2026": {"races": [], "drivers": {"VER": {"pts": [0]}}}}
    (tmp_path / "seasons.json").write_text(json.dumps(season))
    assert not atlas.current(tmp_path)
    season["2026"]["drivers"]["VER"]["back"] = [18.0]
    (tmp_path / "seasons.json").write_text(json.dumps(season))
    assert atlas.current(tmp_path)
