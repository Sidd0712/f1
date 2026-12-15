"""Prediction scorecard: lock each pre-race podium prediction before the race, then grade it against the result.

Two sources feed the scorecard:
- the ledger: predictions frozen by phase_5 between qualifying and the race (append-only, never rewritten);
- the backtest: f1_podium_prior_oof, where each season was predicted by a model trained only on earlier seasons, on the real grid.
A race in the ledger always uses its frozen prediction.
"""

import datetime as dt
import json
import math

import numpy as np
import pandas as pd

BINS = [0.0, 0.05, 0.15, 0.3, 0.5, 0.7, 1.0001]


def norm3(z):
    # same as site/src/model/podium.ts: shift all logits by one constant so the field sums to 3
    z = np.asarray(z, float)
    lo, hi = -15.0, 15.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if (1 / (1 + np.exp(-(z + mid)))).sum() > 3:
            hi = mid
        else:
            lo = mid
    return 1 / (1 + np.exp(-(z + (lo + hi) / 2)))


def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def predict(bundle, entries, mobility=None):
    """Python port of PodiumModel.predict in site/src/model/podium.ts (parity-tested against its fixtures)."""
    m = bundle["model"]
    fills = m["fills"]
    drivers = {d["Driver"]: d for d in bundle["drivers"]}
    teams = {t["TeamKey"]: t for t in bundle["teams"]}
    slot = {int(k): v for k, v in m["slot_table"].items()}
    gap = {int(k): v for k, v in m["gap_by_slot"].items()}

    def pick(row, k):
        return row[k] if row is not None and _num(row.get(k)) is not None else fills[k]

    z = []
    for e in entries:
        g = int(e["grid"])
        r = min(max(slot.get(g, slot[max(slot)]), 0.01), 0.99)
        v = dict(LogGrid=math.log(max(g, 1)), SlotLogit=math.log(r / (1 - r)),
                 QualiGapPct=_num(e.get("gap")) if _num(e.get("gap")) is not None else gap.get(g, fills["gap_global"]),
                 TeamPace=pick(teams.get(e["team"]), "TeamPace"), TeamQuali=pick(teams.get(e["team"]), "TeamQuali"),
                 TeamDnf=pick(teams.get(e["team"]), "TeamDnf"), DriverEdge=pick(drivers.get(e["driver"]), "DriverEdge"),
                 CircuitMobility=mobility if mobility is not None else fills["CircuitMobility"])
        x = [(v[k] - m["mu"][k]) / m["sd"][k] for k in m["features"]]
        z.append(m["intercept"] + sum(a * b for a, b in zip(x, m["coef"])))
    p = norm3(z)
    low = min(slot.values())
    return [dict(driver=e["driver"], team=e["team"], grid=int(e["grid"]), p=float(p[i]), baseline=float(slot.get(int(e["grid"]), low))) for i, e in enumerate(entries)]


def _plain(s):
    import unicodedata

    s = unicodedata.normalize("NFKD", str(s))
    return "".join(c for c in s if not unicodedata.combining(c)).lower().replace("_", " ").strip()


def mobility_for(bundle, circuit, location):
    rows = bundle["circuits"]
    hit = next((c for c in rows if _plain(c.get("CircuitName")) == _plain(circuit)), None) or next((c for c in rows if _plain(c.get("Location")) == _plain(location)), None)
    return _num(hit.get("CircuitMobility")) if hit else None


def freeze(bundle, weekend_grid, calendar, now):
    """The pre-race prediction to lock for the weekend's grid, or None when there is no grid or the race has started."""
    if not weekend_grid:
        return None
    ev = next((c for c in calendar if c["year"] == weekend_grid["year"] and c["round"] == weekend_grid["round"]), None)
    if ev is None or not ev["sessions"].get("race"):
        return None
    start = dt.datetime.fromisoformat(ev["sessions"]["race"].replace("Z", "+00:00"))
    if now >= start:
        return None
    picks = predict(bundle, weekend_grid["grid"], mobility_for(bundle, ev["circuit"], ev["location"]))
    return dict(year=int(ev["year"]), round=int(ev["round"]), race=ev["race"], frozenAt=now.strftime("%Y-%m-%dT%H:%M:%SZ"),
                raceStart=ev["sessions"]["race"], modelAsOf=bundle["model"].get("asof"), picks=picks)


def _slot_rates(prior, year):
    old = prior[prior["Year"] < year].dropna(subset=["GridPosition", "FinalPosition"])
    if old.empty:
        return {}
    return (old["FinalPosition"] <= 3).groupby(old["GridPosition"].astype(int)).mean().to_dict()


def _backtest_races(prior, results):
    rounds = results.drop_duplicates(["Year", "Race"]).set_index(["Year", "Race"])
    out = {}
    for year, g in prior.groupby("Year"):
        rates = _slot_rates(prior, year)
        low = min(rates.values()) if rates else 0.15
        for race, r in g.groupby("Race"):
            if (year, race) not in rounds.index:
                continue
            info = rounds.loc[(year, race)]
            picks = [dict(driver=x.Driver, grid=int(x.GridPosition) if pd.notna(x.GridPosition) else None, p=float(x.Prior),
                          baseline=float(rates.get(int(x.GridPosition), low)) if pd.notna(x.GridPosition) else low) for x in r.itertuples()]
            out[(int(year), int(info["Round"]))] = dict(year=int(year), round=int(info["Round"]), race=race, source="backtest", picks=picks)
    return out


def _grade(entry, finish):
    pos = {d: p for d, p in finish.items()}
    rows = []
    for p in entry["picks"]:
        fp = pos.get(p["driver"])
        rows.append(dict(p, finish=fp, podium=int(fp is not None and fp <= 3)))
    rows.sort(key=lambda r: -r["p"])
    y = np.array([r["podium"] for r in rows], float)
    pm = np.array([r["p"] for r in rows])
    pb = np.array([r["baseline"] for r in rows])
    top3 = rows[:3]
    podium = sorted((r for r in rows if r["podium"]), key=lambda r: r["finish"])
    surprise = min(podium, key=lambda r: r["p"]) if podium else None
    return dict(
        picks=[dict(driver=r["driver"], p=r["p"], finish=r["finish"]) for r in top3],
        podium=[dict(driver=r["driver"], p=r["p"], finish=r["finish"], grid=r.get("grid")) for r in podium],
        hits=int(sum(r["podium"] for r in top3)),
        brier=float(np.mean((pm - y) ** 2)), baseBrier=float(np.mean((pb - y) ** 2)),
        surprise=dict(driver=surprise["driver"], p=surprise["p"], finish=surprise["finish"]) if surprise and surprise["p"] < 0.2 else None,
    ), rows


def _slug(year, rnd):
    return f"{int(year)}-{int(rnd):02d}"


def build(prior, results, ledger, backtest=None):
    """scorecard.json: graded races, season totals and a calibration table. ledger: list of frozen entries (dicts).
    backtest: ready-made backtest entries to use instead of deriving them from prior."""
    entries = {(e["year"], e["round"]): dict(e, source="backtest") for e in backtest} if backtest is not None else _backtest_races(prior, results)
    for e in ledger:
        entries[(e["year"], e["round"])] = dict(e, source="frozen")
    fin = {}
    for (year, rnd), g in results.groupby(["Year", "Round"]):
        fin[(int(year), int(rnd))] = {r.Driver: int(r.FinalPosition) for r in g.itertuples() if pd.notna(r.FinalPosition)}
    dates = {(int(y), int(r)): str(d)[:10] for (y, r), d in results.groupby(["Year", "Round"])["EventDate"].first().items()}
    races, pending, all_rows = [], [], []
    for key in sorted(entries):
        e = entries[key]
        if not fin.get(key):
            if e["source"] == "frozen":
                top = sorted(e["picks"], key=lambda r: -r["p"])[:3]
                pending.append(dict(slug=_slug(*key), year=key[0], round=key[1], race=e["race"], frozenAt=e.get("frozenAt"), picks=[dict(driver=r["driver"], p=r["p"]) for r in top]))
            continue
        g, rows = _grade(e, fin[key])
        all_rows += [dict(r, year=key[0], source=e["source"]) for r in rows]
        races.append(dict(slug=_slug(*key), year=key[0], round=key[1], race=e["race"], date=dates.get(key), source=e["source"], frozenAt=e.get("frozenAt"), **g))
    seasons = []
    for year in sorted({r["year"] for r in races}):
        rs = [r for r in races if r["year"] == year]
        seasons.append(dict(year=year, races=len(rs), hits=sum(r["hits"] for r in rs), brier=float(np.mean([r["brier"] for r in rs])),
                            baseBrier=float(np.mean([r["baseBrier"] for r in rs])), frozen=sum(r["source"] == "frozen" for r in rs)))
    calib = []
    if all_rows:
        df = pd.DataFrame(all_rows)
        df["bin"] = pd.cut(df["p"], BINS, right=False, labels=False)
        for b, h in df.groupby("bin"):
            calib.append(dict(lo=BINS[int(b)], hi=min(BINS[int(b) + 1], 1.0), predicted=float(h["p"].mean()), observed=float(h["podium"].mean()), n=int(len(h))))
    return dict(races=races, pending=pending, seasons=seasons, calibration=calib)


def ledger_rows(table):
    """Ledger entries from the f1_prediction_ledger table (one JSON blob per race)."""
    if table is None or len(table) == 0:
        return []
    return [json.loads(j) for j in table["Json"]]
