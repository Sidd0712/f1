"""Lap rows straight from a recorded SignalR stream; works when recording joined mid-race (FastF1's parser does not)."""

import ast
import json
from datetime import datetime

import pandas as pd


def _merge(base, upd):
    if isinstance(upd, dict) and isinstance(base, list):
        for k, v in upd.items():
            i = int(k)
            base.extend([{}] * (i + 1 - len(base)))
            base[i] = _merge(base[i], v)
        return base
    if isinstance(upd, dict) and isinstance(base, dict):
        for k, v in upd.items():
            base[k] = _merge(base.get(k), v)
        return base
    return upd


def _secs(s):
    if not s:
        return None
    try:
        m, _, rest = s.rpartition(":")
        return (float(m) * 60 if m else 0) + float(rest)
    except ValueError:
        return None


def _ts(s):
    s = s.rstrip("Z")
    head, _, frac = s.partition(".")
    return datetime.fromisoformat(head + ("." + frac[:6].ljust(6, "0") if frac else "") + "+00:00")


class Stream:
    # incremental: feed() only the bytes appended since the last call
    def __init__(self, year, race):
        self.year, self.race = year, race
        self.st = {"TimingData": {}, "TimingAppData": {}, "DriverList": {}, "TrackStatus": {}}
        self.seen, self.rows, self.t0, self.now = {}, [], None, None

    def feed(self, raw: bytes):
        st, seen, rows, year, race = self.st, self.seen, self.rows, self.year, self.race
        for line in raw.replace(bytes([0]), b"").decode("utf-8", "replace").splitlines():
            try:
                cat, msg, dt = ast.literal_eval(line)
            except (ValueError, SyntaxError):
                continue
            if cat not in st and cat != "Heartbeat":
                continue
            if isinstance(msg, str):
                msg = json.loads(msg)
            if dt:
                self.now = _ts(dt)
            elif cat == "Heartbeat":
                self.now = _ts(msg["Utc"])
            now = self.now
            if now is None:
                continue
            self.t0 = self.t0 or now
            if cat == "Heartbeat":
                continue
            st[cat] = _merge(st[cat], msg)
            if cat != "TimingData":
                continue
            for num, d in st["TimingData"].get("Lines", {}).items():
                n = d.get("NumberOfLaps")
                if not n:
                    continue
                if not dt or num not in seen or seen[num] >= n:
                    seen[num] = max(seen.get(num, n), n)
                    continue
                seen[num] = n
                stints = st["TimingAppData"].get("Lines", {}).get(num, {}).get("Stints") or []
                stints = list(stints.values()) if isinstance(stints, dict) else stints
                last = stints[-1] if stints else {}
                t = (now - self.t0).total_seconds()
                rows.append(dict(Year=year, Race=race, Driver=st["DriverList"].get(num, {}).get("Tla", num), LapNumber=n,
                                 Position=int(d["Position"]) if str(d.get("Position", "")).isdigit() else None,
                                 LapTime=_secs((d.get("LastLapTime") or {}).get("Value")), Time=t, Stint=len(stints) or 1,
                                 TyreLife=last.get("TotalLaps"), TrackStatus=str(st["TrackStatus"].get("Status", "1")),
                                 PitInTime=t if d.get("InPit") else None, PitOutTime=t if d.get("PitOut") else None,
                                 Compound=last.get("Compound"), HasPit=int(bool(d.get("PitOut")))))
        return pd.DataFrame(self.rows)


def stream_laps(raw: bytes, year, race) -> pd.DataFrame:
    return Stream(year, race).feed(raw)
