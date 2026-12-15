import datetime as dt
import json
from pathlib import Path

import pandas as pd

from site_export import export as ex
from site_export import scorecard as sc
from site_export.test_export import jolpica_payload, tables

FIX = Path(__file__).resolve().parent.parent / "site" / "src" / "test" / "fixtures"


def test_predict_matches_site_model():
    bundle = json.loads((FIX / "podium_bundle.json").read_text(encoding="utf8"))
    for c in json.loads((FIX / "podium_parity.json").read_text(encoding="utf8")):
        out = sc.predict(bundle, c["entries"], c["mobility"])
        for r, e in zip(out, c["expected"]):
            assert r["driver"] == e["driver"] and abs(r["p"] - e["p"]) < 1e-6 and abs(r["baseline"] - e["baseline"]) < 1e-9
        assert abs(sum(r["p"] for r in out) - 3) < 1e-6


def results():
    rows = []
    for rnd, order in ((1, ["VER", "HAM", "BOT", "NOR"]), (2, ["NOR", "VER", "HAM", "BOT"])):
        for i, d in enumerate(order):
            rows.append(dict(Year=2025, Round=rnd, Race=f"R{rnd}", EventDate=f"2025-03-0{rnd}", Driver=d, FinalPosition=float(i + 1)))
    return pd.DataFrame(rows)


def prior():
    rows = [dict(Year=2024, Race="Old", Round=1.0, Driver=d, Prior=0.5, GridPosition=float(g), FinalPosition=float(g)) for d, g in (("VER", 1), ("HAM", 2), ("BOT", 3), ("NOR", 4))]
    for rnd in (1, 2):
        rows += [dict(Year=2025, Race=f"R{rnd}", Round=float(rnd), Driver=d, Prior=p, GridPosition=float(g), FinalPosition=None)
                 for d, p, g in (("VER", 0.9, 1), ("HAM", 0.8, 2), ("BOT", 0.7, 3), ("NOR", 0.05, 4))]
    return pd.DataFrame(rows)


def test_build_grades_races_and_seasons():
    out = sc.build(prior(), results(), [])
    r1, r2 = out["races"]
    assert r1["slug"] == "2025-01" and r1["source"] == "backtest" and r1["hits"] == 3
    assert [p["driver"] for p in r1["picks"]] == ["VER", "HAM", "BOT"] and r1["surprise"] is None
    assert r2["hits"] == 2 and r2["surprise"] == {"driver": "NOR", "p": 0.05, "finish": 1}
    s = out["seasons"][0]
    assert s["year"] == 2025 and s["races"] == 2 and s["hits"] == 5 and s["frozen"] == 0
    assert sum(c["n"] for c in out["calibration"]) == 8
    assert all(0 <= c["observed"] <= 1 for c in out["calibration"])


def test_frozen_entry_wins_and_pending_shows():
    frozen = dict(year=2025, round=2, race="R2", frozenAt="2025-03-01T18:00:00Z", picks=[dict(driver="NOR", grid=4, p=0.6, baseline=0.1), dict(driver="VER", grid=1, p=0.5, baseline=0.6)])
    upcoming = dict(year=2025, round=3, race="R3", frozenAt="2025-03-08T18:00:00Z", picks=[dict(driver="HAM", grid=1, p=0.7, baseline=0.6)])
    out = sc.build(prior(), results(), [frozen, upcoming])
    r2 = out["races"][1]
    assert r2["source"] == "frozen" and r2["picks"][0]["driver"] == "NOR" and r2["frozenAt"] == "2025-03-01T18:00:00Z"
    assert out["pending"] == [dict(slug="2025-03", year=2025, round=3, race="R3", frozenAt="2025-03-08T18:00:00Z", picks=[dict(driver="HAM", p=0.7)])]


def test_freeze_only_before_the_race():
    bundle = json.loads((FIX / "podium_bundle.json").read_text(encoding="utf8"))
    cal = [dict(year=2026, round=22, race="Las Vegas Grand Prix", location="Las Vegas", circuit="Las Vegas Strip Circuit", sessions=dict(quali=None, sprint=None, race="2026-11-21T06:00:00Z"))]
    grid = dict(year=2026, round=22, grid=[dict(driver=e["driver"], team=e["team"], grid=e["grid"]) for e in json.loads((FIX / "podium_parity.json").read_text())[0]["entries"]])
    before = sc.freeze(bundle, grid, cal, dt.datetime(2026, 11, 20, 12, tzinfo=dt.timezone.utc))
    assert before["round"] == 22 and before["frozenAt"] == "2026-11-20T12:00:00Z" and abs(sum(p["p"] for p in before["picks"]) - 3) < 1e-6
    assert sc.freeze(bundle, grid, cal, dt.datetime(2026, 11, 21, 6, tzinfo=dt.timezone.utc)) is None
    assert sc.freeze(bundle, None, cal, dt.datetime(2026, 11, 20, tzinfo=dt.timezone.utc)) is None


def test_export_writes_scorecard_and_returns_new_freeze(tmp_path):
    t = tables()
    summary = ex.write_site_data(t, ex.calendar_from_jolpica(jolpica_payload()), str(tmp_path), "2026-11-16")
    card = json.loads((tmp_path / "scorecard.json").read_text(encoding="utf8"))
    assert card["races"][0]["slug"] == "2020-04" and card["races"][0]["source"] == "backtest"
    assert "Finished" not in (tmp_path / "index.json").read_text(encoding="utf8")
    assert summary["frozen"] is None


def test_export_does_not_refreeze_a_locked_race(tmp_path):
    bundle = json.loads((FIX / "podium_bundle.json").read_text(encoding="utf8"))
    t = tables()
    t["f1_podium_model"] = pd.DataFrame([{"Json": json.dumps(bundle["model"])}])
    for k, name in (("drivers", "f1_podium_driver_form"), ("teams", "f1_podium_team_form"), ("circuits", "f1_podium_circuits"), ("recentGrids", "f1_podium_recent_grids")):
        t[name] = pd.DataFrame(bundle[k])
    t["f1_quali_results"] = pd.DataFrame([dict(Year=2026, Round=22, Race="Las Vegas Grand Prix", Driver=d, TeamKey=k, QualiPosition=p)
                                          for d, k, p in [("VER", "Red Bull Racing", 2.0), ("HAM", "Ferrari", 1.0)]])
    now = dt.datetime(2026, 11, 20, 12, tzinfo=dt.timezone.utc)
    s1 = ex.write_site_data(t, ex.calendar_from_jolpica(jolpica_payload()), str(tmp_path / "a"), "2026-11-17", now=now)
    assert s1["frozen"]["round"] == 22 and [p["driver"] for p in s1["frozen"]["picks"]] == ["HAM", "VER"]
    t["f1_prediction_ledger"] = pd.DataFrame([dict(Year=2026, Round=22, Json=json.dumps(s1["frozen"]))])
    s2 = ex.write_site_data(t, ex.calendar_from_jolpica(jolpica_payload()), str(tmp_path / "b"), "2026-11-17", now=now + dt.timedelta(hours=1))
    assert s2["frozen"] is None
    card = json.loads((tmp_path / "b" / "scorecard.json").read_text(encoding="utf8"))
    assert card["pending"][0]["round"] == 22 and card["pending"][0]["frozenAt"] == "2026-11-20T12:00:00Z"


def test_from_exported_site_folder(tmp_path):
    from site_export import scorecard_from_site as sfs

    ex.write_site_data(tables(), ex.calendar_from_jolpica(jolpica_payload()), str(tmp_path), "2026-11-16")
    exported = json.loads((tmp_path / "scorecard.json").read_text(encoding="utf8"))
    (tmp_path / "scorecard.json").unlink()
    rebuilt = sfs.from_folder(tmp_path)
    assert [r["slug"] for r in rebuilt["races"]] == [r["slug"] for r in exported["races"]]
    a, b = rebuilt["races"][0], exported["races"][0]
    assert a["picks"] == b["picks"] and a["hits"] == b["hits"] and abs(a["brier"] - b["brier"]) < 1e-3  # meta.json rounds to 4 dp
