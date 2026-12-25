"""Per-circuit facts the Replay map needs beyond the outline, worked out once from OpenF1 location data (2023 on).

For each circuit, site/src/trackmeta.json holds:
  dir   +1 if cars run in the outline's path order, -1 if against it
  sf    where the start/finish line sits on the outline (0..1, path order)
  pit   the pit lane drawn in outline coordinates: {"d": svg path, "in": entry, "out": exit} (fractions on the outline)
The outline (site/src/tracks.json) comes from a GeoJSON set whose start point and direction are arbitrary, so without
these the map can't place a car "2 s behind the leader" on the right side of the leader.

python -m site_export.trackmeta <site data dir with index.json>
"""

import json
import math
import sys
from pathlib import Path

import numpy as np

from site_export.positions import FIRST_YEAR, _t, _trace_lap, fetch, find_session, fit, lap_ends, path_points, project, site_tracks


MAX_JUMP = 15.0  # outline units between two samples in the pits; the limiter allows about 2
MIN_LANE = 8.0  # entry to exit, straight across: shorter is a car parked in its garage


def _circ_median(s):
    a = np.asarray(s) * 2 * math.pi
    return float((math.atan2(np.sin(a).mean(), np.cos(a).mean()) / (2 * math.pi)) % 1)


def _smooth(v, k=5):
    pad = np.pad(v, k // 2, mode="edge")
    return np.array([np.median(pad[i:i + k]) for i in range(len(v))])


def pit_segment(loc, date, lane, slow=30.0):
    """x/y of one trip down the pit lane. OpenF1's pit `date` lands near the exit; the lane is the slow stretch
    (pit limiter, then the stop) around the moment the car stood still, before that date."""
    d0 = _t(date)
    m = (loc[:, 0] > d0 - lane - 40) & (loc[:, 0] < d0 + 20)
    W = loc[m]
    if len(W) < 20:
        return None
    v = np.hypot(*np.diff(W[:, 1:], axis=0).T) / np.maximum(np.diff(W[:, 0]), 1e-3) / 10  # m/s
    v = _smooth(np.append(v, v[-1]))
    win = (W[:, 0] > d0 - lane - 5) & (W[:, 0] < d0)
    if not win.any():
        return None
    i = int(np.argmin(np.where(win, v, np.inf)))
    if v[i] > 8:
        return None  # never stopped: not a usable stop
    a = b = i
    while a > 0 and v[a - 1] < slow:
        a -= 1
    while b < len(v) - 1 and v[b + 1] < slow:
        b += 1
    dur = W[b, 0] - W[a, 0]
    if not (0.6 * lane < dur < 1.6 * lane + 10):
        return None
    return W[a:b + 1, 1:3]


def _path(P):
    P = np.asarray(P)
    keep = [0]
    for i in range(1, len(P)):
        if np.hypot(*(P[i] - P[keep[-1]])) >= 0.8:
            keep.append(i)
    if keep[-1] != len(P) - 1:
        keep.append(len(P) - 1)
    Q = P[keep]
    return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in Q)


def circuit_meta(race, outline_d, get=fetch, log=print):
    key = find_session(race["year"], race["date"], get)
    if key is None:
        return None
    outline = path_points(outline_d)
    ends, start = lap_ends(get("laps", session_key=key))
    pits = [p for p in get("pit", session_key=key) if p.get("lane_duration") or p.get("pit_duration")]
    # prefer someone who stopped mid-race, so one download gives the fit, the direction, the line and the pit lane
    order = sorted(pits, key=lambda p: abs(p["lap_number"] - 20))
    tried = set()
    best = None
    for p in order[:6] or [None]:
        n = p["driver_number"] if p else next(iter(ends), None)
        if n is None or n in tried:
            continue
        tried.add(n)
        rows = [r for r in get("location", session_key=key, driver_number=n) if r["x"] or r["y"]]
        if len(rows) < 1000:
            continue
        loc = np.array([[_t(r["date"]), r["x"], r["y"]] for r in rows])
        loc = loc[np.argsort(loc[:, 0])]
        tr = _trace_lap(loc, ends, n)
        if tr is None:
            continue
        f, err = fit(tr, outline)
        if err > 4:
            log(f"  {race['circuit']}: fit {err:.2f}, skipped driver {n}")
            continue
        XY = f(loc[:, 1:3])
        s = project(XY, outline)
        ds = np.diff(s)
        ds = (ds + 0.5) % 1 - 0.5
        moving = np.abs(ds) > 1e-4
        direction = 1 if np.median(ds[moving]) > 0 else -1
        e = ends.get(n, {})
        cross = [t for L, t in e.items() if 3 <= L]
        sf = _circ_median(np.interp(cross, loc[:, 0], np.unwrap(s * 2 * math.pi) / (2 * math.pi)) % 1) if cross else None
        out = dict(dir=direction, sf=round(sf, 4) if sf is not None else 0.0, fit=round(err, 2), race=race["slug"])
        for q in [x for x in pits if x["driver_number"] == n]:
            seg = pit_segment(loc, q["date"], q.get("lane_duration") or q["pit_duration"])
            if seg is None:
                continue
            P = f(seg)
            if np.hypot(*np.diff(P, axis=0).T).max() > MAX_JUMP or np.hypot(*(P[-1] - P[0])) < MIN_LANE:
                continue  # pushed into the garage or lost its signal: not a trip down the lane
            si = project(P[:1], outline)[0]
            so = project(P[-1:], outline)[0]
            out["pit"] = {"d": _path(P), "in": round(float(si), 4), "out": round(float(so), 4)}
            break
        if "pit" in out:
            return out
        best = best or out  # everything but the pit lane: see if another car shows it
    return best


def main(data_dir, only=None):
    tracks = site_tracks()
    races = json.loads((Path(data_dir) / "index.json").read_text(encoding="utf8"))["races"]
    dest = Path(__file__).resolve().parents[1] / "site" / "src" / "trackmeta.json"
    meta = json.loads(dest.read_text(encoding="utf8")) if dest.exists() else {}
    by = {}
    for r in races:
        if r["year"] >= FIRST_YEAR and r["circuit"] in tracks:
            by.setdefault(r["circuit"], []).append(r)
    for c, rs in sorted(by.items()):
        if only and c not in only:
            continue
        for r in sorted(rs, key=lambda r: (-r["year"], -r["round"]))[:3]:
            try:
                m = circuit_meta(r, tracks[c])
            except Exception as e:  # network or data gaps: try an older race
                print(f"{c} {r['slug']}: {e!r}")
                continue
            if m:
                meta[c] = m
                print(c, {k: v for k, v in m.items() if k != "pit"}, "pit" in m)
                break
    dest.write_text(json.dumps(dict(sorted(meta.items())), indent=1, ensure_ascii=False) + "\n", encoding="utf8")


if __name__ == "__main__":
    main(sys.argv[1], set(sys.argv[2:]) or None)
