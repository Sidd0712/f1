"""
Pre-race podium probability: pure numpy/pandas, used by live/serve.py and
site_export/make_parity.py (the site runs the same model in site/src/model/podium.ts).

Mirrors predict_field in notebooks/phase_3_podium.ipynb: logistic score on grid and
recent form, shifted per race so the field's podium probabilities sum to 3, with an
80% range from a bootstrap ensemble.
"""

import json

import numpy as np
import pandas as pd


def norm3(z):
    lo, hi = -15.0, 15.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if (1 / (1 + np.exp(-(z + mid)))).sum() > 3:
            hi = mid
        else:
            lo = mid
    return 1 / (1 + np.exp(-(z + (lo + hi) / 2)))


class FutureModel:
    def __init__(self, model_json, drivers, teams, circuits, recent_grids):
        self.m = json.loads(model_json) if isinstance(model_json, str) else model_json
        self.feats = self.m["features"]
        self.mu = np.array([self.m["mu"][f] for f in self.feats])
        self.sd = np.array([self.m["sd"][f] for f in self.feats])
        self.coef = np.array(self.m["coef"])
        self.ens = [(np.array(e["coef"]), e["intercept"]) for e in self.m["ensemble"]]
        self.drivers = drivers.set_index("Driver")
        self.teams = teams.set_index("TeamKey")
        self.circuits = circuits
        self.recent_grids = recent_grids
        self.fills = self.m["fills"]
        self.gap_by_slot = {int(k): v for k, v in self.m["gap_by_slot"].items()}
        self.slot_table = {int(k): v for k, v in self.m["slot_table"].items()}
        order = self.teams["TeamPace"].fillna(-1).rank(ascending=False, method="min")
        self.team_rank = order.astype(int).to_dict()

    @property
    def current_drivers(self):
        return self.drivers[self.drivers["Current"]]

    def default_order(self):
        # current drivers ranked by team pace then driver edge: a plausible grid before qualifying
        d = self.current_drivers.copy()
        d["pace"] = d["TeamKey"].map(self.teams["TeamPace"]).fillna(-1)
        return d.sort_values(["pace", "DriverEdge"], ascending=False).index.tolist()

    def slot_logit(self, g):
        r = min(max(self.slot_table.get(g, self.slot_table[max(self.slot_table)]), 0.01), 0.99)
        return float(np.log(r / (1 - r)))

    def features(self, entries, mobility):
        rows = []
        for e in entries:
            drv = self.drivers.loc[e["driver"]] if e["driver"] in self.drivers.index else None
            tm = self.teams.loc[e["team"]] if e["team"] in self.teams.index else None
            g = int(e["grid"])
            gap = e.get("gap")
            v = {
                "LogGrid": np.log(max(g, 1)),
                "SlotLogit": self.slot_logit(g),
                "QualiGapPct": gap if gap is not None and not pd.isna(gap) else self.gap_by_slot.get(g, self.fills["gap_global"]),
                "TeamPace": tm["TeamPace"] if tm is not None and pd.notna(tm["TeamPace"]) else self.fills["TeamPace"],
                "TeamQuali": tm["TeamQuali"] if tm is not None and pd.notna(tm["TeamQuali"]) else self.fills["TeamQuali"],
                "TeamDnf": tm["TeamDnf"] if tm is not None and pd.notna(tm["TeamDnf"]) else self.fills["TeamDnf"],
                "DriverEdge": drv["DriverEdge"] if drv is not None and pd.notna(drv["DriverEdge"]) else self.fills["DriverEdge"],
                "CircuitMobility": mobility if mobility is not None else self.fills["CircuitMobility"],
            }
            rows.append([v[f] for f in self.feats])
        return (np.array(rows, dtype=float) - self.mu) / self.sd

    def predict(self, entries, mobility=None):
        x = self.features(entries, mobility)
        p = norm3(x @ self.coef + self.m["intercept"])
        ps = np.array([norm3(x @ c + b) for c, b in self.ens])
        base = np.array([self.slot_table.get(int(e["grid"]), min(self.slot_table.values())) for e in entries])
        out = []
        for i, e in enumerate(entries):
            drv = self.drivers.loc[e["driver"]] if e["driver"] in self.drivers.index else None
            tm = self.teams.loc[e["team"]] if e["team"] in self.teams.index else None
            new_team = tm is None or bool(tm["TeamNew"])
            new_driver = drv is None or bool(drv["DriverNew"])
            lo, hi = float(np.percentile(ps[:, i], 10)), float(np.percentile(ps[:, i], 90))
            if new_team or new_driver:
                lo, hi = max(0.0, p[i] - 1.6 * (p[i] - lo)), min(1.0, p[i] + 1.6 * (hi - p[i]))
            out.append(dict(driver=e["driver"], team=e["team"], grid=int(e["grid"]), p=float(p[i]), lo=lo, hi=hi, baseline=float(base[i]),
                            new_team=new_team, new_driver=new_driver, why=self.why(e, drv, tm)))
        return out

    def why(self, e, drv, tm):
        bullets = [f"Starts P{int(e['grid'])}: that slot has finished on the podium {self.slot_table.get(int(e['grid']), 0) * 100:.0f}% of the time since 2019."]
        if tm is None or pd.isna(tm["TeamPace"]):
            bullets.append("No recent results for this team, so it is treated as a back-of-grid car with a wide range.")
        else:
            rk = self.team_rank.get(e["team"])
            bullets.append(f"{e['team']} is {self._ordinal(rk)} of {len(self.team_rank)} teams on recent car pace (weighted toward this season).")
        if drv is None or bool(drv["DriverNew"]):
            bullets.append("Few races on record, so the driver gets a rookie prior and a wider range.")
        elif pd.notna(drv["DriverEdge"]):
            edge = drv["DriverEdge"]
            bullets.append(f"Recently finishing {abs(edge):.1f} points {'ahead of' if edge > 0 else 'behind'} teammates on average.")
        return bullets

    @staticmethod
    def _ordinal(n):
        return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"
