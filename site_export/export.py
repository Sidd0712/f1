"""Turn the pipeline's tables into the static site's JSON files (pure pandas)."""

import json
import math

import numpy as np
import pandas as pd

KEY = ["Year", "Race"]


def slug(year, rnd):
    return f"{int(year)}-{int(rnd):02d}"


def _clean(o):
    if isinstance(o, dict):
        return {str(k): _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        f = float(o)
        return None if math.isnan(f) or math.isinf(f) else round(f, 4)
    if isinstance(o, np.bool_):
        return bool(o)
    if o is pd.NaT:
        return None
    return o


def dump(obj):
    return json.dumps(_clean(obj), separators=(",", ":"), ensure_ascii=False)


def _num(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) or pd.isna(v) else v


def _hex(c):
    c = str(c or "").strip().lstrip("#")
    return "#" + c.upper() if len(c) == 6 else "#888888"


def _darken(h, f=0.5):
    r, g, b = (int(h[i:i + 2], 16) for i in (1, 3, 5))
    return "#{:02X}{:02X}{:02X}".format(int(r * f), int(g * f), int(b * f))


TYRES = {"SOFT": "S", "MEDIUM": "M", "HARD": "H", "INTERMEDIATE": "I", "WET": "W", "HYPERSOFT": "S", "ULTRASOFT": "S", "SUPERSOFT": "S", "SUPERHARD": "H"}


def compound_letter(c):
    # 2018's hyper/ultra/super-soft count as Soft; unknown or missing -> None
    return TYRES.get(str(c).upper()) if c is not None else None


def team_table(state):
    out = {}
    for (year, team), g in state.groupby(["Year", "TeamName"]):
        col = _hex(g["TeamColor"].dropna().mode().iloc[0] if g["TeamColor"].notna().any() else None)
        out.setdefault(str(int(year)), {})[team] = {"color": col, "accent": _darken(col), "drivers": sorted(g["Driver"].dropna().unique().tolist())}
    return out


def _round_of(results, year, race):
    r = results[(results["Year"] == year) & (results["Race"] == race)]
    return int(r["Round"].iloc[0]) if len(r) else 0


def race_index(results, state, live, prior):
    laps = state.groupby(KEY)["LapNumber"].max()
    circ = state.groupby(KEY)["Circuit"].first()
    live_keys = set(map(tuple, live[KEY].drop_duplicates().values.tolist()))
    prior_keys = set(map(tuple, prior[KEY].drop_duplicates().values.tolist()))
    rows = []
    for (year, rnd, race), g in results.groupby(["Year", "Round", "Race"]):
        k = (year, race)
        has = k in laps.index
        rows.append(dict(slug=slug(year, rnd), year=int(year), round=int(rnd), race=race, circuit=circ.get(k, g["CircuitName"].iloc[0]),
                         location=g["Location"].iloc[0], date=str(g["EventDate"].iloc[0]), laps=int(laps[k]) if has else None,
                         hasLaps=bool(has), hasLive=k in live_keys, hasPrior=k in prior_keys))
    return sorted(rows, key=lambda r: (r["year"], r["round"]))


def _slot_rates(prior, year):
    old = prior[prior["Year"] < year].dropna(subset=["GridPosition", "FinalPosition"])
    if old.empty:
        return {}
    return (old["FinalPosition"] <= 3).groupby(old["GridPosition"].astype(int)).mean().to_dict()


def start_grid(res):
    """Drivers in starting-grid order from a race's results rows, or [] when the grid isn't known."""
    if res is None or res.empty or "GridPosition" not in res or res["GridPosition"].isna().all():
        return []
    g = res.dropna(subset=["GridPosition"]).sort_values(["GridPosition", "Driver"])
    return g["Driver"].drop_duplicates().tolist()


def race_meta(year, race, state, results, prior):
    s = state[(state["Year"] == year) & (state["Race"] == race)]
    res = results[(results["Year"] == year) & (results["Race"] == race)]
    names = dict(zip(res["Driver"], res["FullName"]))
    first = s.sort_values("LapNumber").drop_duplicates("Driver")
    drivers = [dict(code=r.Driver, number=r.DriverNumber, name=names.get(r.Driver, r.BroadcastName), team=r.TeamName, color=_hex(r.TeamColor)) for r in first.itertuples()]
    # the official starting grid (after penalties) when the results carry it; the lap-0 row is qualifying order, which a penalty breaks
    grid = start_grid(res)
    if not grid:
        start = s[s["LapNumber"] == s["LapNumber"].min()].sort_values("Position", na_position="last")
        grid = start["Driver"].tolist()
    grid += [d["code"] for d in drivers if d["code"] not in grid]
    p = prior[(prior["Year"] == year) & (prior["Race"] == race)]
    pri = None
    if len(p):
        rates = _slot_rates(prior, year)
        pri = [dict(code=r.Driver, p=r.Prior, baseline=rates.get(int(r.GridPosition)) if pd.notna(r.GridPosition) else None) for r in p.itertuples()]
    return dict(slug=slug(year, _round_of(results, year, race)), year=int(year), round=_round_of(results, year, race), race=race,
                circuit=s["Circuit"].iloc[0] if len(s) else None, laps=int(s["LapNumber"].max()) if len(s) else 0, drivers=drivers, grid=grid, prior=pri)


def lap_chunks(state, pairs, live, size=10, grid=None):
    if state.empty:
        return []
    year, race = state["Year"].iloc[0], state["Race"].iloc[0]
    if grid:
        # lap 0 is the start: line the cars up on the real grid, not in qualifying order
        slot = {d: i + 1 for i, d in enumerate(grid)}
        zero = state["LapNumber"] == 0
        state = state.copy()
        state.loc[zero, "Position"] = state.loc[zero, "Driver"].map(slot).astype(float)
    pr = pairs[(pairs["Year"] == year) & (pairs["Race"] == race)]
    lv = live[(live["Year"] == year) & (live["Race"] == race)]
    laps = {}
    for lap, g in state.groupby("LapNumber"):
        g = g.sort_values("Position", na_position="last")
        cars = [dict(d=r.Driver, pos=int(r.Position) if pd.notna(r.Position) else None, gap=_num(r.GapToAhead), lead=_num(r.DeltaToLeader),
                     cmp=compound_letter(r.Compound), age=int(r.TyreLife) if pd.notna(r.TyreLife) else None,
                     pit=bool(r.HasPit), out=bool(pd.isna(r.Position))) for r in g.itertuples()]
        b = pr[pr["LapNumber"] == lap]
        battles = [dict(t=r.Trailing, l=r.Leading, gap=r.Gap, closing=r.Closing, tyre=r.TyreDelta, p=r.P, band=r.Band) for r in b.itertuples()]
        l = lv[lv["LapNumber"] == lap]
        lives = [dict(d=r.Driver, podium=r.PodiumP, win=r.WinP) for r in l.itertuples()]
        laps[int(lap)] = dict(sc=bool(g["SC"].fillna(False).any()), cars=cars, battles=battles, live=lives)
    last = max(laps)
    out = []
    for k in range(0, last // size + 1):
        lo, hi = k * size, k * size + size - 1
        sel = {str(n): v for n, v in laps.items() if lo <= n <= hi and n != last}
        if sel:
            out.append(_clean(dict(chunk=k, **{"from": lo, "to": hi}, laps=sel)))
    # the final lap is its own file so the finishing order only loads at the flag
    out.append(_clean(dict(chunk="final", **{"from": last, "to": last}, laps={str(last): laps[last]})))
    return out


def race_result(year, race, results):
    r = results[(results["Year"] == year) & (results["Race"] == race)].sort_values("FinalPosition")
    return dict(slug=slug(year, _round_of(results, year, race)),
                finish=[dict(code=x.Driver, pos=_num(x.FinalPosition), status=x.Status, points=x.Points) for x in r.itertuples()])


def running_order_table(state, results):
    s = state.dropna(subset=["Position"]).merge(results[["Year", "Race", "Driver", "FinalPosition"]], on=["Year", "Race", "Driver"], how="inner")
    s = s.dropna(subset=["FinalPosition"])
    laps = s.groupby(KEY)["LapNumber"].transform("max").clip(lower=1)
    s = s.assign(Dec=(10 * s["LapNumber"] / laps).astype(int).clip(0, 9), Rank=s["Position"].astype(int))
    out = {}
    for name, hit in (("podium", s["FinalPosition"] <= 3), ("win", s["FinalPosition"] == 1)):
        rates = hit.groupby([s["Dec"], s["Rank"]]).mean()
        tab = {}
        for (d, r), v in rates.items():
            tab.setdefault(str(int(d)), {})[str(int(r))] = float(v)
        out[name] = tab
    return out


def weekend_grid(results, calendar, as_of):
    up = [c for c in calendar if c["sessions"]["race"] and c["sessions"]["race"][:10] >= as_of]
    if not up:
        return None
    nxt = min(up, key=lambda c: (c["year"], c["round"]))
    r = results[(results["Year"] == nxt["year"]) & (results["Round"] == nxt["round"])].dropna(subset=["QualiPosition"]).sort_values("QualiPosition")
    if r.empty:
        return None
    return dict(year=nxt["year"], round=nxt["round"], grid=[dict(driver=x.Driver, team=x.TeamKey, grid=i + 1) for i, x in enumerate(r.itertuples())])


def plan_rows(state, top=10):
    """What each top-10 finisher actually did in each race: compound order, pit laps and stint lengths."""
    rows = []
    for (year, race, circ), g in state.groupby(["Year", "Race", "Circuit"]):
        last = g["LapNumber"].max()
        for drv, x in g.sort_values("LapNumber").groupby("Driver"):
            end = x[x["LapNumber"] == x["LapNumber"].max()]
            if x["LapNumber"].max() < last or end["Position"].isna().all() or end["Position"].iloc[0] > top:
                continue
            first = x[x["LapNumber"] >= 1]
            if first.empty:
                continue
            stops = first[first["HasPit"] == 1]
            # a tyre change on lap 1-2 is a red-flag or first-lap-damage swap, not a strategy: start on what it fitted
            early = stops[stops["LapNumber"] <= 2]
            start = compound_letter(early["Compound"].iloc[-1]) if not early.empty else compound_letter(first["Compound"].iloc[0])
            stops = stops[stops["LapNumber"] > 2]
            pits = stops["LapNumber"].tolist()
            seq = [start] + [compound_letter(c) for c in stops["Compound"]]
            if None in seq:
                continue
            bounds = [1.0] + pits + [last + 1]
            rows.append(dict(Circuit=circ, Year=int(year), Race=race, Driver=drv, Finish=int(end["Position"].iloc[0]), Laps=float(last), Seq="-".join(seq),
                             Stops=len(pits), Pits=[int(p) for p in pits], Stints=[bounds[i + 1] - bounds[i] for i in range(len(bounds) - 1)]))
    return pd.DataFrame(rows)


def strategy_profiles(state, rows=None):
    # what top-10 finishers actually did at each circuit: stop counts, compound order, stint lengths
    df = plan_rows(state) if rows is None else rows
    out = {}
    if df.empty:
        return out
    df["Wet"] = df["Seq"].str.contains("[IW]")
    for circ, g in df.groupby("Circuit"):
        # a different layout under the same circuit name (Bahrain's 2020 outer loop) isn't the same race: keep the usual distance only
        usual = g["Laps"].median()
        g = g[(g["Laps"] - usual).abs() <= 0.15 * usual]
        # a race counts as wet when most of its top-10 finishers ran an inter or wet tyre
        wet_race = g.groupby(["Year", "Race"])["Wet"].mean() > 0.5
        g = g.assign(WetRace=[bool(wet_race[(y, r)]) for y, r in zip(g["Year"], g["Race"])])
        dry, wet = g[~g["WetRace"] & ~g["Wet"]], g[g["WetRace"]]
        base = dry if len(dry) else g
        stops = base["Stops"].value_counts(normalize=True).sort_index().round(4)
        out[circ] = dict(races=int(g[["Year", "Race"]].drop_duplicates().shape[0]), years=[int(g["Year"].min()), int(g["Year"].max())],
                         laps=int(round(usual)), stops={str(int(k)): float(v) for k, v in stops.items()},
                         dryRaces=int(dry[["Year", "Race"]].drop_duplicates().shape[0]), plans=_plans(dry, usual),
                         wet=dict(races=int(wet[["Year", "Race"]].drop_duplicates().shape[0]), years=sorted(int(y) for y in wet["Year"].unique()),
                                  plans=_plans(wet, usual)))
    return out


def race_conditions(state):
    """Per circuit: how often a safety car (and a VSC, where the state has it) came out, the time a pit stop costs and
    how fast each tyre wears. Pit loss and wear need per-lap times (LapTime); without them only the safety-car odds come out."""
    out = {}
    if state is None or state.empty:
        return out
    s = state[state["LapNumber"] >= 1]
    for circ, g in s.groupby("Circuit"):
        laps = g.groupby(["Year", "Race"])["LapNumber"].max()
        usual = laps.median()
        keep = laps[(laps - usual).abs() <= 0.15 * usual].index
        g = g.set_index(["Year", "Race"]).loc[lambda d: d.index.isin(keep)].reset_index()
        per = g.groupby(["Year", "Race"])
        sc = per["SC"].apply(lambda x: bool(x.fillna(False).any()))
        c = dict(races=int(len(sc)), sc=int(sc.sum()))
        if "VSC" in g:
            c["vsc"] = int(per["VSC"].apply(lambda x: bool(x.fillna(False).any())).sum())
        if "LapTime" in g and g["LapTime"].notna().any():
            pl, wear = _pit_loss(g), _wear(g)
            if pl is not None:
                c["pitLoss"] = round(pl, 1)
            if wear:
                c["wear"] = wear
        out[circ] = c
    return out


def _green(g):
    # racing laps only: no safety car, not lap 1, no pit in or out, a sane time
    g = g.sort_values(["Year", "Race", "Driver", "LapNumber"])
    pit_next = g.groupby(["Year", "Race", "Driver"])["HasPit"].shift(-1).fillna(0)
    ok = (~g["SC"].fillna(False).astype(bool)) & (g["LapNumber"] > 1) & (g["HasPit"] == 0) & (pit_next == 0) & g["LapTime"].between(40, 200)
    if "VSC" in g:
        ok &= ~g["VSC"].fillna(False).astype(bool)
    return g[ok]


def _pit_loss(g):
    """Median time a stop costs: in-lap plus out-lap, minus the green laps either side of them (so tyre wear and fuel
    burn around the stop cancel out). HasPit marks the out-lap, the first on new tyres."""
    g = g.sort_values(["Year", "Race", "Driver", "LapNumber"]).copy()
    by = g.groupby(["Year", "Race", "Driver"])
    sc = g["SC"].fillna(False).astype(bool)
    if "VSC" in g:
        sc |= g["VSC"].fillna(False).astype(bool)
    g["Calm"] = ~sc
    g["In"], g["Before"], g["After"] = by["LapTime"].shift(1), by["LapTime"].shift(2), by["LapTime"].shift(-1)
    calm = by["Calm"].shift(2).fillna(False) & by["Calm"].shift(1).fillna(False) & g["Calm"] & by["Calm"].shift(-1).fillna(False)
    quiet = (by["HasPit"].shift(1).fillna(1) == 0) & (by["HasPit"].shift(-1).fillna(1) == 0)
    stops = g[(g["HasPit"] == 1) & (g["LapNumber"] > 3) & calm.astype(bool) & quiet]
    loss = (stops["In"] + stops["LapTime"] - stops["Before"] - stops["After"]).dropna()
    loss = loss[loss.between(5, 60)]
    return float(loss.median()) if len(loss) >= 10 else None


# lap time a car gains per lap as fuel burns off; inside one stint tyre age and fuel load move together,
# so the wear slope can't be told apart from fuel without an outside figure (about 0.035 s a lap is the usual one)
FUEL_GAIN = 0.035


def _wear(g):
    """Seconds a lap each compound loses per lap of tyre age, from green-flag laps inside each stint, fuel-corrected."""
    d = _green(g).dropna(subset=["TyreLife", "Compound"]).copy()
    d["C"] = d["Compound"].map(compound_letter)
    d = d[d["C"].isin(["S", "M", "H"])]
    if d.empty:
        return {}
    d = d.sort_values(["Year", "Race", "Driver", "LapNumber"])
    # a new stint starts whenever tyre age drops or the compound changes
    new = (d.groupby(["Year", "Race", "Driver"])["TyreLife"].diff().fillna(-1) < 0) | (d["C"] != d.groupby(["Year", "Race", "Driver"])["C"].shift())
    d["Stint"] = new.cumsum()
    d = d[d.groupby("Stint")["LapTime"].transform("size") >= 6]
    # drop slow laps (traffic, mistakes) within each stint
    d = d[d["LapTime"] < d.groupby("Stint")["LapTime"].transform("median") + 1.5]
    out = {}
    for c, h in d.groupby("C"):
        if h["Stint"].nunique() < 8:
            continue
        x = h["TyreLife"] - h.groupby("Stint")["TyreLife"].transform("mean")
        y = h["LapTime"] - h.groupby("Stint")["LapTime"].transform("mean")
        if float((x * x).sum()) == 0:
            continue
        out[c] = round(float((x * y).sum() / (x * x).sum()) + FUEL_GAIN, 3)
    return out


def attach_tyres(strat, state):
    """Put the tyre wear model's curves on each circuit's strategy profile, and its numbers in the circuit's 'Tyre wear'
    line, but only when the model passed its walk-forward check; otherwise the straight-line figures stay."""
    from site_export import tyres as ty

    try:
        t = ty.build(state)
    except Exception as e:  # a model problem must never stop the export
        print("tyre model failed:", repr(e))
        return None
    if not t:
        return None
    if t["ships"]:
        c = t["check"]
        checked = dict(years=c["years"], races=c["races"], model=c["mae"]["Model"], baseline=c["mae"][c["baseline"]],
                       baselineName="straight line per stint" if c["baseline"] == "Line" else "no change")
        for circ, prof in t["circuits"].items():
            if circ in strat:
                strat[circ]["tyres"] = dict(prof, checked=checked)
                cond = strat[circ].get("conditions")
                if cond is not None:
                    cond["wear"] = {k: v["perLap"] for k, v in prof["compounds"].items()}
    return t


def _plans(g, laps, top=3):
    if g.empty:
        return []
    plans = []
    for seq, h in g.groupby("Seq"):
        n = len(h["Stints"].iloc[0])
        st = [float(np.median([s[i] for s in h["Stints"] if len(s) == n])) for i in range(n)]
        # medians of each stint needn't add up to the race; scale them so the plan covers the full distance
        st = [x * laps / sum(st) for x in st] if sum(st) > 0 else st
        plans.append(dict(seq=seq, stops=int(h["Stops"].iloc[0]), share=round(len(h) / len(g), 4), races=int(h[["Year", "Race"]].drop_duplicates().shape[0]), stints=st))
    plans.sort(key=lambda p: (-p["share"], -p["races"]))
    return plans[:top]


def _records(df):
    return _clean(df.astype(object).where(df.notna(), None).to_dict("records"))


def podium_bundle(model_json, drivers, teams, circuits, recent_grids):
    return dict(model=json.loads(model_json), drivers=_records(drivers), teams=_records(teams), circuits=_records(circuits), recentGrids=_records(recent_grids))


CAL_EDGES = [0.0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0001]


def _wilson(k, n, z=1.96):
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def calibration(prior):
    """Pre-race podium chances grouped into bins, against how often those drivers made the podium (walk-forward, so out of sample)."""
    if prior is None or prior.empty:
        return []
    d = prior.dropna(subset=["Prior"]).copy()
    d["Hit"] = (d["FinalPosition"] <= 3).astype(float)
    out = []
    for lo, hi in zip(CAL_EDGES[:-1], CAL_EDGES[1:]):
        b = d[(d["Prior"] >= lo) & (d["Prior"] < hi)]
        if len(b) < 10:
            continue
        k = int(b["Hit"].sum())
        a, z = _wilson(k, len(b))
        out.append(dict(lo=lo, hi=min(hi, 1.0), n=int(len(b)), predicted=round(float(b["Prior"].mean()), 4), observed=round(k / len(b), 4),
                        obsLo=round(float(a), 4), obsHi=round(float(z), 4)))
    return out


def how_we_know(live_bt, podium_bt, bands, prior=None):
    return dict(live=_records(live_bt), podium=_records(podium_bt), bands=_records(bands), calibration=calibration(prior))


def _iso(s):
    return f"{s['date']}T{s.get('time', '00:00:00Z')}" if s else None


def calendar_from_jolpica(payload):
    out = []
    for r in payload["MRData"]["RaceTable"]["Races"]:
        out.append(dict(year=int(r["season"]), round=int(r["round"]), race=r["raceName"], location=r["Circuit"]["Location"]["locality"], circuitId=r["Circuit"].get("circuitId"),
                        circuit=r["Circuit"]["circuitName"], sessions=dict(quali=_iso(r.get("Qualifying")), sprint=_iso(r.get("Sprint")), race=_iso(r))))
    return out


def standings_from_jolpica(drivers_payload, teams_payload):
    """Championship tables (sprints included) from Jolpica's driverstandings and constructorstandings answers."""
    try:
        dl = drivers_payload["MRData"]["StandingsTable"]["StandingsLists"][0]
    except (KeyError, IndexError, TypeError):
        return None
    try:
        tl = teams_payload["MRData"]["StandingsTable"]["StandingsLists"][0]["ConstructorStandings"]
    except (KeyError, IndexError, TypeError):
        tl = []
    drivers = [dict(pos=int(x["position"]) if x.get("position") else i + 1, code=x["Driver"].get("code") or x["Driver"]["familyName"][:3].upper(),
                    name=f"{x['Driver']['givenName']} {x['Driver']['familyName']}", team=(x.get("Constructors") or [{}])[-1].get("name", ""),
                    points=float(x["points"]), wins=int(x["wins"])) for i, x in enumerate(dl["DriverStandings"])]
    teams = [dict(pos=int(x["position"]) if x.get("position") else i + 1, team=x["Constructor"]["name"], points=float(x["points"]), wins=int(x["wins"]))
             for i, x in enumerate(tl)]
    return dict(year=int(dl["season"]), round=int(dl["round"]), drivers=drivers, teams=teams)


def _write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dump(obj), encoding="utf8")


def write_site_data(tables, calendar, out_dir, as_of, now=None, standings=None):
    import datetime as dt
    from pathlib import Path

    from site_export import scorecard as sc

    out = Path(out_dir)
    t = tables
    state, results, live, pairs, prior = t["f1_replay_lap_state"], t["f1_race_results"], t["f1_live_predictions"], t["f1_battle_pairs"], t["f1_podium_prior_oof"]
    idx = race_index(results, state, live, prior)
    wgrid = weekend_grid(pd.concat([results, t.get("f1_quali_results", pd.DataFrame())]), calendar, as_of)
    _write(out / "index.json", dict(asOf=as_of, races=idx, calendar=calendar, teams=team_table(state), runningOrder=running_order_table(state, results), weekendGrid=wgrid,
                                     standings=standings))
    bundle = podium_bundle(t["f1_podium_model"]["Json"].iloc[0], t["f1_podium_driver_form"], t["f1_podium_team_form"], t["f1_podium_circuits"], t["f1_podium_recent_grids"])
    _write(out / "podium.json", bundle)
    # lock this weekend's prediction once, between qualifying and the race; the caller appends it to f1_prediction_ledger
    ledger = sc.ledger_rows(t.get("f1_prediction_ledger"))
    try:
        frozen = sc.freeze(_clean(bundle), wgrid, calendar, now or dt.datetime.now(dt.timezone.utc))
    except Exception as e:  # never let the scorecard stop the export
        print("scorecard: could not freeze this weekend's prediction:", repr(e))
        frozen = None
    if frozen and any((e["year"], e["round"]) == (frozen["year"], frozen["round"]) for e in ledger):
        frozen = None
    # testing and practice pace for the season-ahead page; absent until the cars run
    from site_export import pace as pc

    team_of = {d["Driver"]: d["TeamKey"] for d in bundle["drivers"] if d.get("Current")}
    pace = pc.pace_json(t.get("f1_session_pace"), calendar, dt.date.fromisoformat(as_of), team_of, results)
    if pace:
        _write(out / "pace.json", pace)
    # car-adjusted driver ratings: loaded only by the Drivers page (built from qualifying gaps and race laps)
    try:
        from site_export import ratings as rt

        ratings = rt.ratings_json(results, state, as_of)
        if ratings:
            _write(out / "ratings.json", ratings)
    except Exception as e:  # never let the ratings stop the export
        print("ratings failed:", repr(e))
    # loaded only by the Scorecard page, never up front: it holds results
    _write(out / "scorecard.json", sc.build(prior, results, ledger + ([frozen] if frozen else [])))
    _write(out / "howweknow.json", how_we_know(t["f1_live_backtest"], t["f1_podium_backtest"], t["f1_battle_bands"], prior))
    plans = plan_rows(state)
    strat = strategy_profiles(state, plans.copy())
    for circ, c in race_conditions(state).items():
        if circ in strat:
            strat[circ]["conditions"] = c
    tyre = attach_tyres(strat, state)
    _write(out / "strategy.json", strat)
    files, n = 3, 0
    # split once: filtering the full tables again for every race and lap is slow
    by_race, pairs_by, live_by = (dict(tuple(x.groupby(KEY))) for x in (state, pairs, live))
    # post-race debriefs: what we said against what happened (loaded only by the debrief page: they hold results)
    from site_export import debrief as db

    calls = db.entries(prior, results, ledger)
    steps = db.safe_steps(results, state)
    for r in idx:
        if not r["hasLaps"]:
            continue
        k = (r["year"], r["race"])
        s, pr, lv = by_race[k], pairs_by.get(k, pairs.iloc[:0]), live_by.get(k, live.iloc[:0])
        d = out / "races" / r["slug"]
        meta = race_meta(r["year"], r["race"], s, results, prior)
        _write(d / "meta.json", meta)
        _write(d / "result.json", race_result(r["year"], r["race"], results))
        try:
            _write(d / "debrief.json", db.build(r["year"], r["race"], r["round"], meta["circuit"] or r["circuit"], results, lv, pr,
                                                calls.get((r["year"], r["round"])), plans, steps))
            files += 1
        except Exception as e:  # one race's debrief must never stop the export
            print("debrief failed for", r["slug"], repr(e))
        for c in lap_chunks(s, pr, lv, grid=meta["grid"]):
            _write(d / f"laps-{c['chunk']}.json", c)
            files += 1
        files += 2
        n += 1
    # pit duels (undercut and overcut) per race and per circuit, from the same laps
    try:
        from site_export import undercut

        undercut.write(out)
    except Exception as e:
        print("undercut failed:", repr(e))
    # head to head for every pair of drivers, from the same race files
    try:
        from site_export import rivals

        rivals.write(out)
    except Exception as e:
        print("rivals failed:", repr(e))
    # circuit guides, on-track tables and season points races, from the same race files
    try:
        from site_export import atlas

        atlas.write(out)
    except Exception as e:
        print("atlas failed:", repr(e))
    return dict(races=n, files=files, frozen=frozen, tyres=tyre and tyre["check"])
