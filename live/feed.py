"""F1 live timing via FastF1 (owner's own F1 TV login, laptop only), converted to master-table lap rows."""

import threading
import time
from pathlib import Path

import pandas as pd

SECONDS = ["Time", "LapTime", "PitInTime", "PitOutTime"]
COLS = ["Year", "Race", "Driver", "LapNumber", "Position", "LapTime", "Time", "Stint", "TyreLife", "TrackStatus", "PitInTime", "PitOutTime", "Compound", "HasPit"]


def to_master(laps, year, race):
    # FastF1 Laps (timedeltas) -> the columns live.features / live.engine expect, in seconds
    d = pd.DataFrame(laps).copy()
    for c in SECONDS:
        if c in d:
            d[c] = pd.to_timedelta(d[c].astype("object"), errors="coerce").dt.total_seconds()
    d["Year"], d["Race"] = year, race
    d["HasPit"] = d["PitOutTime"].notna().astype(int) if "PitOutTime" in d else 0
    for c in COLS:
        if c not in d:
            d[c] = None
    return d[COLS]


class FastF1Source:
    # records the SignalR stream to a file and re-parses it every `every` seconds; FastF1 handles the F1 TV token
    def __init__(self, year, round_, race, out_dir, every=5):
        self.year, self.round, self.race, self.every = year, round_, race, every
        self.file = Path(out_dir) / f"live_{year}_{round_}.txt"
        self.file.parent.mkdir(parents=True, exist_ok=True)

    def _record(self):
        from fastf1.livetiming.client import SignalRClient

        SignalRClient(str(self.file), filemode="a", timeout=3600).start()

    def frames(self):
        from live.stream import Stream

        threading.Thread(target=self._record, daemon=True).start()
        parser, pos = Stream(self.year, self.race), 0
        while True:
            time.sleep(self.every)
            if not self.file.exists():
                continue
            try:
                with open(self.file, "rb") as f:
                    f.seek(pos)
                    chunk = f.read()
                cut = chunk.rfind(b"\n") + 1
                pos += cut
                d = parser.feed(chunk[:cut])
                if len(d):
                    yield d
            except Exception as e:
                print("live feed not ready yet:", e)
