import json
import math

import numpy as np

from site_export import positions as P

SQUARE = "M10 10 L110 10 L110 110 L10 110 Z"
SHAPE = "M10 10 L110 10 L110 60 L60 60 L60 110 L10 110 Z"  # no symmetry, so only one fit is right


def _loop(n=400, rot=0.7, scale=37.0, flip=True, off=(5000, -3000)):
    """A lap of the square path in a rotated, scaled, mirrored frame, like OpenF1's x/y."""
    O = P.resample(P.path_points(SHAPE), n)
    X = (O - 60) * scale
    if flip:
        X[:, 1] *= -1
    c, s = math.cos(rot), math.sin(rot)
    return X @ np.array([[c, -s], [s, c]]) + np.array(off)


def test_fit_recovers_a_rotated_mirrored_trace():
    f, err = P.fit(_loop(), P.path_points(SHAPE))
    assert err < 0.5
    assert np.allclose(f(_loop()[:1]), [[10, 10]], atol=1.5)


def test_project_runs_along_the_path():
    out = P.path_points(SQUARE)
    s = P.project(np.array([[10, 10], [60, 10], [110, 60], [10, 60]]), out)
    assert np.allclose(s, [0, 0.125, 0.375, 0.875], atol=1e-6)


def test_leader_times_from_laps():
    laps = [{"driver_number": 1, "lap_number": L, "date_start": f"2024-03-02T15:0{L}:00+00:00", "lap_duration": 60.0} for L in (1, 2, 3)]
    laps += [{"driver_number": 2, "lap_number": L, "date_start": f"2024-03-02T15:0{L}:02+00:00", "lap_duration": 60.0} for L in (1, 2, 3)]
    ends, start = P.lap_ends(laps)
    assert P.leader_times(ends, start, 3) == [0.0, 60.0, 120.0, 180.0]


def _fake_api(laps=3, lap_s=60):
    t0 = 1709391600.0  # 2024-03-02T15:00:00Z
    trace = _loop(n=120)

    def iso(t):
        import datetime as dt
        return dt.datetime.fromtimestamp(t, dt.timezone.utc).isoformat()

    def get(path, **kw):
        if path == "sessions":
            return [{"session_key": 9, "date_start": "2024-03-02T15:00:00+00:00"}]
        if path == "drivers":
            return [{"driver_number": 1, "name_acronym": "AAA"}, {"driver_number": 2, "name_acronym": "BBB"}]
        lag = {1: 0, 2: 3}
        if path == "laps":
            return [{"driver_number": n, "lap_number": L, "date_start": iso(t0 + (L - 1) * lap_s + lag[n]), "lap_duration": lap_s} for n in (1, 2) for L in range(1, laps + 21)]
        if path == "location":
            n = kw["driver_number"]
            rows = []
            for i in range((laps + 20) * 4 * lap_s):
                t = i / 4
                x, y = trace[int((t / lap_s) * len(trace)) % len(trace)]
                rows.append({"date": iso(t0 + t + lag[n]), "x": x, "y": y})
            return rows

    return get


def test_race_positions_and_chunks(tmp_path):
    pos = P.race_positions(2024, "2024-03-02", SHAPE, {"AAA", "BBB"}, 25, get=_fake_api(laps=5))
    assert pos["fit"] < 1 and len(pos["T"]) == 26 and pos["T"][1] == 60.0
    a, b = pos["cars"]["AAA"], pos["cars"]["BBB"]
    assert len(a) == len(b) == 25 * 60 + 1
    assert a[0] == a[60] and b[3] == a[0]  # one lap later, same place; BBB 3 s behind
    P.write_race(pos, tmp_path)
    idx = json.loads((tmp_path / "pos.json").read_text())
    assert idx["chunk"] == 10 and len(idx["t"]) == 26
    c1 = json.loads((tmp_path / "pos-1.json").read_text())
    assert c1["from"] == 600 and len(c1["cars"]["AAA"]) == 601
    assert sorted(p.name for p in tmp_path.glob("pos-*.json")) == ["pos-0.json", "pos-1.json", "pos-2.json"]


def test_write_positions_skips_old_and_done(tmp_path):
    races = [{"slug": "2022-01", "year": 2022, "round": 1, "circuit": "X", "date": "2022-03-20", "laps": 3, "hasLaps": True},
             {"slug": "2024-01", "year": 2024, "round": 1, "circuit": "X", "date": "2024-03-02", "laps": 3, "hasLaps": True}]
    assert P.write_positions(races, tmp_path, {"X": SHAPE}, get=_fake_api(), log=lambda *_: None) == 1
    assert (tmp_path / "races" / "2024-01" / "pos.json").exists() and not (tmp_path / "races" / "2022-01").exists()
    assert P.write_positions(races, tmp_path, {"X": SHAPE}, get=_fake_api(), log=lambda *_: None) == 0


def test_store_is_copied_into_a_fresh_export(tmp_path):
    store, out = tmp_path / "store", tmp_path / "out"
    races = [{"slug": "2024-01", "year": 2024, "round": 1, "circuit": "X", "date": "2024-03-02", "laps": 3, "hasLaps": True}]
    (out / "races" / "2024-01").mkdir(parents=True)
    (out / "races" / "2024-01" / "meta.json").write_text(json.dumps({"drivers": [{"code": "AAA"}]}))
    P.write_positions(races, store, {"X": SHAPE}, get=_fake_api(), log=lambda *_: None, meta_dir=out)
    assert list(json.loads((store / "races" / "2024-01" / "pos-0.json").read_text())["cars"]) == ["AAA"]
    assert P.copy_into(store, out) == 2 and (out / "races" / "2024-01" / "pos.json").exists()
