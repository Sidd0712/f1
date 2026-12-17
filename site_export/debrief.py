"""Post-race debrief: what we said before and during a race, set against what happened.

One file per race (races/<slug>/debrief.json), written by the export for every race with lap data. It holds results,
so only the debrief page loads it. Four parts, each left out when its source table has nothing for the race:
- podium: every driver's pre-race podium chance (the locked call when the ledger has one, else the walk-forward
  backtest), grid slot and finish;
- live: lap by lap, who the in-race model made favourite and the eventual winner's chance;
- battles: the pass calls (one per fight: the chance on its first lap, graded on whether the pass came within 5 laps);
- strategy: the circuit's usual plan from earlier seasons, next to what the top 10 actually did;
- ratings: teammate calls the driver ratings made beforehand, and how far the race moved each rating.
"""

import pandas as pd

from site_export import export as ex
from site_export import scorecard as sc

HIGH = 0.5  # a pass call at or above this counts as "we said it would happen"


def _podium(entry, res):
    if entry is None or not entry.get("picks"):
        return None
    finish = {r.Driver: int(r.FinalPosition) for r in res.itertuples() if pd.notna(r.FinalPosition)}
    status = dict(zip(res["Driver"], res["Status"])) if "Status" in res else {}
    grid = {r.Driver: int(r.GridPosition) for r in res.itertuples() if pd.notna(r.GridPosition) and r.GridPosition > 0}
    graded, _ = sc._grade(entry, finish)
    rows = []
    for p in entry["picks"]:
        d = p["driver"]
        rows.append(dict(d=d, grid=grid.get(d, p.get("grid")), p=float(p["p"]), base=p.get("baseline"), finish=finish.get(d), status=status.get(d)))
    rows.sort(key=lambda r: -r["p"])
    return dict(source=entry.get("source", "backtest"), frozenAt=entry.get("frozenAt"), rows=rows, hits=graded["hits"],
                brier=graded["brier"], baseBrier=graded["baseBrier"])


def _live(lv, winner, podium):
    if lv is None or lv.empty or winner is None:
        return None
    laps = []
    for lap, g in lv.groupby("LapNumber"):
        fav = g.loc[g["WinP"].idxmax()]
        w = g[g["Driver"] == winner]
        laps.append([int(lap), fav["Driver"], float(fav["WinP"]), float(w["WinP"].iloc[0]) if len(w) else 0.0])
    # the lap from which the winner stayed the model's favourite to the flag
    since = None
    for lap, fav, _, _ in reversed(laps):
        if fav != winner:
            break
        since = lap
    # and the lap from which the model's top three by podium chance was the real podium, to the end
    pod_since = None
    if podium:
        want = set(podium)
        for lap, g in sorted(lv.groupby("LapNumber"), key=lambda x: -x[0]):
            if set(g.nlargest(3, "PodiumP")["Driver"]) != want:
                break
            pod_since = int(lap)
    return dict(laps=laps, winnerSince=since, podiumSince=pod_since)


def _group(calls):
    """[passes, calls, average chance we gave] for one group of calls."""
    return [int(sum(c["y"] for c in calls)), len(calls), round(float(sum(c["p"] for c in calls) / len(calls)), 4) if calls else None]


def _battles(pr):
    """One call per fight: a fight is the same two cars on consecutive laps; it's judged on its first lap's chance."""
    if pr is None or pr.empty:
        return None
    p = pr[pr["Clean"].fillna(False).astype(bool)] if "Clean" in pr else pr
    p = p.dropna(subset=["P", "Y"]).sort_values(["Trailing", "Leading", "LapNumber"])
    if p.empty:
        return None
    new = (p.groupby(["Trailing", "Leading"])["LapNumber"].diff() != 1)
    first = p[new.to_numpy()]
    calls = [dict(t=r.Trailing, l=r.Leading, lap=int(r.LapNumber), p=float(r.P), y=int(r.Y)) for r in first.itertuples()]
    hi = [c for c in calls if c["p"] >= HIGH]
    lo = [c for c in calls if c["p"] < HIGH]
    passed = sorted((c for c in calls if c["y"]), key=lambda c: c["p"])
    held = sorted((c for c in calls if not c["y"]), key=lambda c: -c["p"])
    return dict(fights=len(calls), expected=round(float(sum(c["p"] for c in calls)), 2), passes=int(sum(c["y"] for c in calls)),
                hi=_group(hi), lo=_group(lo),
                surprises=[c for c in passed[:3] if c["p"] < 0.3], held=[c for c in held[:3] if c["p"] >= HIGH])


def _strategy(rows, year, race, circuit):
    here = rows[(rows["Year"] == year) & (rows["Race"] == race)] if len(rows) else rows
    if here is None or here.empty:
        return None
    # the usual plan comes from earlier seasons at the circuit only, so it's what a fan could have expected beforehand
    past = rows[(rows["Circuit"] == circuit) & (rows["Year"] < year)]
    usual = ex.strategy_profiles(None, past.copy()).get(circuit) if len(past) else None
    plan = usual["plans"][0] if usual and usual["plans"] else None
    top = [dict(d=r.Driver, finish=int(r.Finish), seq=r.Seq, pits=list(r.Pits)) for r in here.sort_values("Finish").itertuples()]
    return dict(laps=int(here["Laps"].iloc[0]), usual=dict(seq=plan["seq"], share=plan["share"], races=usual["dryRaces"], stints=[round(s, 1) for s in plan["stints"]]) if plan else None,
                top=top, onPlan=sum(t["seq"] == plan["seq"] for t in top) if plan else None)


def build(year, race, rnd, circuit, results, live, pairs, entry, plan_rows, steps):
    res = results[(results["Year"] == year) & (results["Race"] == race)]
    fin = res.dropna(subset=["FinalPosition"]).sort_values("FinalPosition")
    winner = fin["Driver"].iloc[0] if len(fin) else None
    podium = fin["Driver"].head(3).tolist()
    out = dict(slug=ex.slug(year, rnd), year=int(year), round=int(rnd), race=race,
               finish=[dict(d=r.Driver, pos=int(r.FinalPosition) if pd.notna(r.FinalPosition) else None, status=r.Status) for r in res.sort_values("FinalPosition").itertuples()])
    lv = live[(live["Year"] == year) & (live["Race"] == race)] if live is not None and len(live) else None
    pr = pairs[(pairs["Year"] == year) & (pairs["Race"] == race)] if pairs is not None and len(pairs) else None
    parts = dict(podium=_podium(entry, res), live=_live(lv, winner, podium), battles=_battles(pr),
                 strategy=_strategy(plan_rows, year, race, circuit), ratings=(steps or {}).get((int(year), race)))
    out.update({k: v for k, v in parts.items() if v})
    return out


def entries(prior, results, ledger):
    """Pre-race podium calls per (Year, Round): the locked ledger entry when there is one, else the backtest."""
    e = sc._backtest_races(prior, results) if prior is not None and len(prior) else {}
    for x in ledger or []:
        e[(x["year"], x["round"])] = dict(x, source="frozen")
    return e


def safe_steps(results, state):
    try:
        from site_export import ratings as rt

        return rt.debrief_steps(results, state)
    except Exception as err:  # the ratings part is optional
        print("debrief ratings failed:", repr(err))
        return {}
