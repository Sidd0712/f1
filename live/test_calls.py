import json

import numpy as np

from live.calls import Battles
from live.test_battles import states


class Stub:
    # fixed cumulative chances, changed between laps by the test
    def __init__(self, cum):
        self.c = cum

    def cum(self, rows, part="catch"):
        return np.array([self.c] * len(rows))

    def pass_p(self, row):
        return 0.4

    def pass_shadow(self, row):
        return 0.3


def far(n_laps=14):
    return states(n_laps, {n: 4.0 - 0.3 * (n - 1) for n in range(1, n_laps + 1)})


def card(out, key="BBB-AAA"):
    return next((c for c in out["cards"] if c["c"] + "-" + c["a"] == key), None)


def test_catch_card_headline_lap():
    c = card(Battles(Stub([.2, .45, .55, .6, .7]), None).lap(far(), 6))
    assert c["kind"] == "catch" and c["at"] == 9 and abs(c["p"] - 0.55) < 1e-9 and len(c["odds"]) == 5


def test_hold_ignores_small_moves():
    s, hz = far(), Stub([.2, .45, .55, .6, .7])
    b = Battles(hz, None)
    b.lap(s, 6)
    hz.c = [.2, .45, .60, .6, .7]
    assert abs(card(b.lap(s, 7))["p"] - 0.55) < 1e-9
    hz.c = [.2, .45, .66, .6, .7]
    assert abs(card(b.lap(s, 8))["p"] - 0.66) < 1e-9


def test_hold_two_laps_for_headline_change():
    s, hz = far(), Stub([.2, .45, .55, .6, .7])
    b = Battles(hz, None)
    assert card(b.lap(s, 6))["at"] == 9
    hz.c = [.2, .45, .49, .55, .7]
    assert card(b.lap(s, 7))["at"] == 9
    hz.c = [.2, .45, .55, .6, .7]
    assert card(b.lap(s, 8))["at"] == 11


def test_pit_clears_held_card():
    s, hz = states(14, {n: 5.0 - 0.3 * (n - 1) for n in range(1, 15)}), Stub([.2, .45, .55, .6, .7])
    s[7]["cars"][1]["pit"] = True
    b = Battles(hz, None)
    b.lap(s, 6)
    assert card(b.lap(s, 7)) is None
    hz.c = [.2, .45, .60, .6, .7]
    assert abs(card(b.lap(s, 12))["p"] - 0.60) < 1e-9


def test_sc_pauses_all_cards():
    s = far()
    s[7]["sc"] = True
    b = Battles(Stub([.2, .45, .55, .6, .7]), None)
    for n in range(7, 12):
        out = b.lap(s, n)
        assert out["paused"] is True and out["cards"] and all(c["kind"] == "paused" for c in out["cards"])
    out = b.lap(s, 12)
    assert out["paused"] is False and card(out)["kind"] in ("catch", "pass")


def test_settlement_and_tally():
    g = {n: 4.0 - 0.3 * (n - 1) for n in range(1, 15)}
    g[8] = 0.9
    s = states(14, g)
    b = Battles(Stub([.2, .45, .6, .6, .7]), None)
    b.lap(s, 6)
    out = b.lap(s, 9)
    assert out["tally"]["hi"] == [1, 1]
    assert card(out)["last"] == {"lap": 6, "p": 0.6, "hit": True, "kind": "catch"}
    s2 = far()
    s2[8]["sc"] = True
    b2 = Battles(Stub([.2, .45, .6, .6, .7]), None)
    b2.lap(s2, 6)
    assert b2.lap(s2, 9)["tally"] == {"hi": [0, 0], "lo": [0, 0]}


def test_log_idempotent_on_restart(tmp_path):
    log, s = tmp_path / "b.jsonl", far()
    b = Battles(Stub([.2, .45, .55, .6, .7]), log)
    for n in range(6, 9):
        b.lap(s, n)
    b = Battles(Stub([.2, .45, .55, .6, .7]), log)
    for n in range(6, 10):
        b.lap(s, n)
    keys = [(r["lap"], r["key"], r["kind"]) for r in map(json.loads, log.read_text().splitlines())]
    assert len(keys) == len(set(keys)) and {k[0] for k in keys} == {6, 7, 8, 9}


def test_held_lap_never_in_past():
    s = states(16, {n: 1.6 for n in range(1, 17)})
    b = Battles(Stub([.2, .45, .55, .6, .7]), None)
    for n in range(6, 16):
        c = card(b.lap(s, n))
        assert c["at"] > n


def test_corrupt_log_line_skipped(tmp_path):
    log = tmp_path / "b.jsonl"
    log.write_text('{"lap": 6, "key": "BBB-AAA", "kind": "catch", "raw": 0.5}\n{"lap": 7, "ke', encoding="utf8")
    b = Battles(Stub([.2, .45, .55, .6, .7]), log)
    assert (6, "BBB-AAA", "catch") in b.calls
