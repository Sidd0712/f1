"""Battle cards for each live lap: held headlines, hard resets, SC pause, call settlement and the forecast log."""
import json
import math

from live.battles import headline_lap, outcome, pairs_at

WIN = {"catch": 3, "pass": 5}


def _num(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)


class Battles:
    def __init__(self, hazard, log_path=None):
        self.hz, self.log_path = hazard, log_path
        self.hold, self.calls, self.result = {}, {}, {}
        if log_path and log_path.exists():
            for line in log_path.read_text(encoding="utf8").splitlines():
                try:
                    r = json.loads(line)
                except ValueError:
                    continue  # line cut off by a crash mid-write
                self.calls[(r["lap"], r["key"], r["kind"])] = r["raw"]

    def _log(self, n, key, kind, raw, shown, shadow, row, sc):
        k = (n, key, kind)
        if k in self.calls:
            return
        self.calls[k] = raw
        if self.log_path:
            feats = {f: _num(row[f]) for f in self.hz.cfg["features"]} if hasattr(self.hz, "cfg") else {}
            with open(self.log_path, "a", encoding="utf8") as f:
                f.write(json.dumps(dict(lap=n, key=key, kind=kind, raw=raw, shown=shown, shadow=shadow, features=feats, sc=sc)) + "\n")

    def _settle(self, states, n):
        for (n0, key, kind), raw in self.calls.items():
            if (n0, key, kind) in self.result or n0 + WIN[kind] > n:
                continue
            c, a = key.split("-")
            o = outcome(states, n0, c, a, WIN[kind])
            self.result[(n0, key, kind)] = None if o is None else bool(o["catch_lap"] if kind == "catch" else o["pass_lap"])
        tally, last = {"hi": [0, 0], "lo": [0, 0]}, {}
        for (n0, key, kind), hit in sorted(self.result.items()):
            if hit is None:
                continue
            t = tally["hi" if self.calls[(n0, key, kind)] >= 0.5 else "lo"]
            t[0] += hit
            t[1] += 1
            last[key] = {"lap": n0, "p": round(self.calls[(n0, key, kind)], 4), "hit": hit, "kind": kind}
        return tally, last

    def _shown(self, n, key, kind, raw, head, odds, at):
        h = self.hold.get(key)
        fresh = dict(kind=kind, p=raw, head=head, odds=odds, at=at, pend=None, n=0)
        if h is None or h["kind"] != kind or abs(raw - h["p"]) >= 0.10 or (h["at"] is not None and h["at"] <= n):
            self.hold[key] = fresh
        elif head != h["head"]:
            h["n"] = h["n"] + 1 if h["pend"] == head else 1
            h["pend"] = head
            if h["n"] >= 2:
                self.hold[key] = fresh
        else:
            h["pend"], h["n"] = None, 0
        return self.hold[key]

    def lap(self, states, n):
        paused = any(states.get(k, {}).get("sc") for k in range(n - 4, n + 1))
        if paused:
            self.hold.clear()
            tally, _ = self._settle(states, n)
            cars = sorted([c for c in states[n]["cars"] if c.get("pos") and not c.get("out") and c.get("lead") is not None], key=lambda c: c["pos"])
            cards = [dict(c=b["d"], a=a["d"], pc=b["pos"], pa=a["pos"], gap=round(b["lead"] - a["lead"], 3), kind="paused")
                     for a, b in zip(cars, cars[1:]) if 0 < b["lead"] - a["lead"] <= 4]
            return {"cards": cards, "tally": tally, "paused": True}
        rows = pairs_at(states, n)
        catch = [r for r in rows if r["Gap"] > 1]
        cums = dict(zip([id(r) for r in catch], self.hz.cum(catch) if catch else []))
        cards, seen = [], set()
        sc = bool(states[n].get("sc"))
        for r in rows:
            key = r["C"] + "-" + r["A"]
            seen.add(key)
            if r["Gap"] > 1:
                cum = [float(v) for v in cums[id(r)]]
                k, raw = headline_lap(cum), cum[2]
                at = n + k if k else None
                head = ("catch", at, "at" if at else "out" if raw >= 0.25 else "no")
                h = self._shown(n, key, "catch", raw, head, cum, at)
                self._log(n, key, "catch", raw, h["p"], None, r, sc)
                score = 1 + h["p"] if h["at"] or h["p"] >= 0.25 else h["p"]
            else:
                raw = float(self.hz.pass_p(r))
                head = ("pass", 0 if raw < .15 else 1 if raw < .4 else 2 if raw < .6 else 3)
                h = self._shown(n, key, "pass", raw, head, [raw], None)
                self._log(n, key, "pass", raw, h["p"], float(self.hz.pass_shadow(r)), r, sc)
                score = 2 + h["p"]
            cards.append(dict(c=r["C"], a=r["A"], pc=r["PC"], pa=r["PA"], gap=round(r["Gap"], 3), kind=h["kind"], p=round(h["p"], 4),
                              raw=round(raw, 4), odds=[round(v, 4) for v in h["odds"]], at=h["at"], closing=bool(r["Close2"] > 0.2),
                              rate=round(r["Pace3"], 3), aged=_num(r["AgeD"]), tyres=[[r["cmps"][0], r["ages"][0]], [r["cmps"][1], r["ages"][1]]],
                              hist=[round(v, 3) for v in r["hist6"]], score=score))
        for key in set(self.hold) - seen:
            del self.hold[key]
        tally, last = self._settle(states, n)
        for c in cards:
            c["last"] = last.get(c["c"] + "-" + c["a"])
        cards.sort(key=lambda c: -c.pop("score"))
        return {"cards": cards, "tally": tally, "paused": False}
