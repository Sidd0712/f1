import json

import pandas as pd

from site_export import debrief as db
from site_export import export as ex
from site_export import ratings as rt
from site_export.test_export import live_df, pairs_df, prior_df, results_df, state_df
from site_export.test_ratings import results as rating_results


def test_battles_one_call_per_fight():
    rows = [dict(Year=2020, Race="R", LapNumber=lap, Trailing="VER", Leading="HAM", Clean=True, P=p, Y=y)
            for lap, p, y in ((5, 0.6, 1), (6, 0.7, 1), (7, 0.8, 1), (20, 0.1, 0))]
    rows.append(dict(Year=2020, Race="R", LapNumber=9, Trailing="NOR", Leading="LEC", Clean=True, P=0.05, Y=1))
    rows.append(dict(Year=2020, Race="R", LapNumber=12, Trailing="NOR", Leading="LEC", Clean=False, P=0.9, Y=0))  # not clean: never graded
    b = db._battles(pd.DataFrame(rows))
    assert b["fights"] == 3  # laps 5-7 are one fight, lap 20 a new one, NOR-LEC a third
    assert b["hi"] == [1, 1, 0.6] and b["lo"] == [1, 2, 0.075]
    assert b["surprises"][0]["t"] == "NOR" and b["surprises"][0]["p"] == 0.05
    assert b["expected"] == round(0.6 + 0.1 + 0.05, 2) and b["passes"] == 2


def test_live_favourite_since():
    lv = pd.DataFrame([dict(LapNumber=l, Driver=d, WinP=w, PodiumP=pp) for l, d, w, pp in (
        (1, "HAM", 0.6, 0.9), (1, "VER", 0.3, 0.8), (1, "BOT", 0.1, 0.5), (1, "NOR", 0.0, 0.4),
        (2, "HAM", 0.4, 0.9), (2, "VER", 0.5, 0.8), (2, "BOT", 0.1, 0.3), (2, "NOR", 0.0, 0.6),
        (3, "HAM", 0.3, 0.9), (3, "VER", 0.7, 0.9), (3, "BOT", 0.0, 0.7), (3, "NOR", 0.0, 0.1))])
    out = db._live(lv, "VER", ["VER", "HAM", "BOT"])
    assert out["winnerSince"] == 2
    assert out["podiumSince"] == 3
    assert out["laps"][0] == [1, "HAM", 0.6, 0.3]


def test_strategy_usual_plan_uses_earlier_seasons_only():
    rows = pd.DataFrame([dict(Circuit="C", Year=y, Race="R", Driver=d, Finish=i + 1, Laps=50.0, Seq=s, Stops=s.count("-"), Pits=[20] * s.count("-"),
                              Stints=[20, 30] if s.count("-") else [50]) for y, s in ((2019, "M-H"), (2020, "M-H"), (2021, "S-S-H"))
                         for i, d in enumerate(("AAA", "BBB"))])
    st = db._strategy(rows, 2021, "R", "C")
    assert st["usual"]["seq"] == "M-H" and st["usual"]["races"] == 2
    assert [t["seq"] for t in st["top"]] == ["S-S-H", "S-S-H"] and st["onPlan"] == 0
    assert db._strategy(rows, 2019, "R", "C")["usual"] is None  # nothing earlier to go on


def test_build_has_every_part_and_stays_json():
    res, prior = results_df(), prior_df()
    calls = db.entries(prior, res, [])
    plans = ex.plan_rows(state_df())
    out = db.build(2020, "British Grand Prix", 4, "Silverstone Circuit", res, live_df(), pairs_df(), calls.get((2020, 4)), plans, {})
    assert out["slug"] == "2020-04" and out["finish"][0]["d"] == "VER"
    assert out["podium"]["source"] == "backtest" and out["podium"]["rows"][0]["d"] == "HAM" and out["podium"]["rows"][0]["finish"] == 2
    assert out["podium"]["hits"] == 3
    assert out["battles"]["fights"] == 1
    assert "live" in out and "ratings" not in out
    json.loads(ex.dump(out))


def test_locked_call_beats_backtest():
    res, prior = results_df(), prior_df()
    locked = dict(year=2020, round=4, race="British Grand Prix", frozenAt="2020-08-01T15:00:00Z", picks=[dict(driver="BOT", grid=3, p=0.9, baseline=0.3)])
    calls = db.entries(prior, res, [locked])
    pod = db.build(2020, "British Grand Prix", 4, "Silverstone Circuit", res, None, None, calls[(2020, 4)], pd.DataFrame(), {})["podium"]
    assert pod["source"] == "frozen" and pod["frozenAt"] and pod["rows"][0]["d"] == "BOT"


def test_rating_steps_move_with_each_race():
    res = rating_results()
    steps = rt.debrief_steps(res, None)
    s = steps[(2022, "R5")]["quali"]
    # teammates are called before the race: in 2022 BBB (quicker) partners DDD at Fast
    call = next(c for c in s["calls"] if {c["a"], c["b"]} == {"BBB", "DDD"})
    assert call["a"] == "BBB" and call["p"] > 0.8 and call["quicker"] == "BBB" and call["gap"] > 0
    assert set(s["moves"]) == set(res[(res["Year"] == 2022) & (res["Race"] == "R5")]["Driver"])
    # the very first race of the data: nothing known before it, so every call is a coin flip
    first = steps[(2020, "R1")]["quali"]
    assert all(abs(c["p"] - 0.5) < 1e-6 for c in first["calls"])
    # with the full history, the last race's 'after' matches the full fit's season rating
    j = rt.ratings_json(res, None)
    full = {r["code"]: r["quali"]["m"] for r in j["seasons"]["2022"]}
    last = steps[(2022, "R12")]["quali"]["moves"]
    assert all(abs(last[d][1] - full[d]) < 0.01 for d in full)


def test_export_writes_debriefs(tmp_path):
    from site_export.test_export import jolpica_payload, tables

    ex.write_site_data(tables(), ex.calendar_from_jolpica(jolpica_payload()), str(tmp_path), "2026-11-16")
    d = json.loads((tmp_path / "races" / "2020-04" / "debrief.json").read_text(encoding="utf8"))
    assert d["race"] == "British Grand Prix" and d["podium"]["rows"]
    # results only ever sit in per-race files the debrief and replay load on demand
    assert "debrief" not in (tmp_path / "index.json").read_text(encoding="utf8")
