"""Live race state: laps so far -> export-shaped lap states with podium/win chances."""

import json
import time
from pathlib import Path

import numpy as np
import pandas as pd

from live import features as lf
from site_export.export import _clean


class ReplaySource:
    # a finished race fed back lap by lap, to test live mode between race weekends
    def __init__(self, laps):
        self.laps = laps

    def frames(self):
        for n in sorted(self.laps["LapNumber"].dropna().unique()):
            yield self.laps[self.laps["LapNumber"] <= n]


# clean on-track pass within 5 laps, 2018-2026 replay data: (gap band 0-0.5/0.5-1/1-2/2-3 s, closing >0.2 s over 2 laps)
PASS = {(0, 0): 0.39, (0, 1): 0.55, (1, 0): 0.18, (1, 1): 0.30, (2, 0): 0.08, (2, 1): 0.18, (3, 0): 0.05, (3, 1): 0.14}


def battle_odds(cars, earlier):
    old = {c["d"]: c.get("gap") for c in (earlier or {}).get("cars", [])}
    out = []
    for c in cars:
        g = c.get("gap")
        if c.get("pos") is None or c["pos"] < 2 or g is None or g > 3:
            continue
        band = 0 if g <= 0.5 else 1 if g <= 1 else 2 if g <= 2 else 3
        closing = int(old.get(c["d"]) is not None and old[c["d"]] - g > 0.2)
        out.append(dict(t=c["d"], p=PASS[(band, closing)]))
    return out


def _cut(f):
    # data time before which a car with no new lap counts as gone quiet: 1.5 typical laps
    pace = f["LapTime"].dropna().median()
    return f["Time"].max() - 1.5 * (pace if pace == pace else 120)


def running(frame):
    f = frame.dropna(subset=["Time"])
    return set() if f.empty else set(f.groupby("Driver")["Time"].max().loc[lambda s: s >= _cut(f)].index)


def lapped(frame, quiet=True):
    # cars not worth waiting for: a lap or more down, or no lap completed for 1.5 typical laps (pits, retired)
    f = frame.dropna(subset=["Time"])
    if f.empty:
        return set()
    lead = f.groupby("LapNumber")["Time"].min()
    last = f.sort_values("LapNumber").groupby("Driver").last()
    cut = _cut(f) if quiet else -np.inf
    return {d for d, r in last.iterrows()
            if (r["LapNumber"] + 1 in lead.index and r["Time"] > lead[r["LapNumber"] + 1]) or r["Time"] < cut}


class LiveRace:
    def __init__(self, year, race, race_laps, prior, models_dir, battle_log=None):
        from xgboost import XGBClassifier
        from live.battles import Hazard
        from live.calls import Battles

        m = Path(models_dir)
        self.pod = XGBClassifier()
        self.pod.load_model(str(m / "podium_xgb.json"))
        w = json.loads((m / "win_logit.json").read_text())
        self.win_coef, self.win_b = np.array(w["coef"]), w["intercept"]
        hz = m / "battle_hazard.json"
        self.battles = Battles(Hazard.from_json(hz), battle_log) if hz.exists() else None
        self.tab = {tuple(int(x) for x in k.split(",")): v for k, v in json.loads((m / "running.json").read_text()).items()}
        self.year, self.race, self.race_laps = year, race, race_laps
        self.prior = prior[(prior["Year"] == year) & (prior["Race"] == race)]
        self.frame = None
        self.states = {}
        self.final = 0
        self.updated = None

    def _win(self, x):
        return 1 / (1 + np.exp(-(x @ self.win_coef + self.win_b)))

    def _emit(self, upto):
        d = lf.build_features(self.frame, self.prior, race_laps={(self.year, self.race): self.race_laps})
        raw = self.frame.drop_duplicates(["Driver", "LapNumber"]).set_index(["Driver", "LapNumber"])
        seen = set()
        down = lapped(self.frame, quiet=False)
        moving = down & running(self.frame)
        out = []
        for n in sorted(d["LapNumber"].unique()):
            g = d[d["LapNumber"] == n].sort_values("Rank")
            here = set(g["Driver"])
            flag = n == self.race_laps  # final lap: shown at the flag and refilled as each car crosses the line
            if n > upto or (n <= self.final and not flag) or (not flag and len(here) < 0.6 * len(seen - down)):  # skip laps mostly lost in a restart gap; lapped cars aren't due yet
                seen |= here
                continue
            podium, win = lf.score_lap(g, lambda x: self.pod.predict_proba(x)[:, 1], self._win, self.tab)
            cars = []
            for r in g.itertuples():
                row = raw.loc[(r.Driver, n)]
                cmp = row.get("Compound")
                cars.append(dict(d=r.Driver, pos=int(r.Rank), gap=None if r.Rank == 1 else r.GapToAhead, lead=r.DeltaToLeader,
                                 cmp=cmp[0] if isinstance(cmp, str) and cmp else None, age=int(row["TyreLife"]) if pd.notna(row.get("TyreLife")) else None,
                                 pit=bool(row.get("HasPit", 0)) or pd.notna(row.get("PitOutTime")), out=False))
            # lapped cars: race order and gaps from the last lap each has completed, like the TV tower
            behind = d[d["Driver"].isin((seen - here) & moving) & (d["LapNumber"] < n)]
            behind = behind.sort_values("LapNumber").groupby("Driver").last().reset_index()
            for r in behind.sort_values(["LapNumber", "DeltaToLeader"], ascending=[False, True]).itertuples():
                m, ahead = r.LapNumber, cars[-1]["d"]
                row = raw.loc[(r.Driver, m)]
                gap = r.Time - raw.loc[(ahead, m), "Time"] if (ahead, m) in raw.index else None
                cmp = row.get("Compound")
                cars.append(dict(d=r.Driver, pos=len(cars) + 1, gap=gap, lead=r.DeltaToLeader,
                                 cmp=cmp[0] if isinstance(cmp, str) and cmp else None, age=int(row["TyreLife"]) if pd.notna(row.get("TyreLife")) else None,
                                 pit=bool(row.get("HasPit", 0)) or pd.notna(row.get("PitOutTime")), out=False))
            here = here | set(behind["Driver"])
            prev = self.states.get(n - 1)
            prev_missing = {c["d"] for c in prev["cars"] if c["out"] or c.get("missing")} if prev else set()
            for drv in sorted(seen - here):
                cars.append(dict(d=drv, pos=None, gap=None, lead=None, cmp=None, age=None, pit=False, out=drv in prev_missing and drv not in moving, missing=True))
            seen |= here
            earlier = self.states.get(n - 2) or self.states.get(n - 3)
            st = _clean(dict(lap=int(n), sc=bool(g["SC"].max()), cars=cars, battles=battle_odds(cars, earlier),
                             live=[dict(d=x, podium=p, win=w) for x, p, w in zip(g["Driver"], podium, win)]))
            self.states[n] = st
            if self.battles:
                st.update(_clean(self.battles.lap(self.states, int(n))))
            out.append(st)
        self.updated = time.time()
        return out

    def update(self, frame):
        # a lap is shown once every car that ran the lap before has completed it; cars a lap down, gone quiet,
        # or already past it (their lap fell in a restart gap) are not waited for; the leader two laps on forces it
        self.frame = frame
        top = int(frame["LapNumber"].max())
        final = self.final
        if top >= self.race_laps:
            final = top
        else:
            rows = frame.dropna(subset=["Position"]).groupby("LapNumber")["Driver"].agg(set)
            last = frame.groupby("Driver")["LapNumber"].max()
            down = lapped(frame)
            for n in range(final + 1, top + 1):
                past = set(last[last > n].index)
                need = (rows.get(n - 1, set()) if n > 1 else set(self.prior["Driver"])) - down
                if not (need <= rows.get(n, set()) | past or top >= n + 2):
                    break
                final = n
        self._emit(final)
        new = [self.states[n] for n in range(self.final + 1, final + 1) if n in self.states]
        self.final = final
        return new

    def finish(self):
        if self.frame is None:
            return []
        top = int(self.frame["LapNumber"].max())
        self._emit(top)
        new = [self.states[n] for n in range(self.final + 1, top + 1) if n in self.states]
        self.final = top
        return new

    def snapshot(self):
        return _clean(dict(year=self.year, race=self.race, raceLaps=self.race_laps, updatedAt=self.updated,
                           laps={str(int(n)): s for n, s in sorted(self.states.items())}))
