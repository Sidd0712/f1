"""Where every car was on track, second by second, from OpenF1's free location data (2023 onwards).

OpenF1 gives x/y in the timing system's own frame (about 1/10 m, arbitrary origin and rotation). We fit that frame
onto the circuit outline the site draws (site/src/tracks.json) once per race, then store each car as its distance
along that outline, 0..1, sampled once a second. The site turns that back into a point with getPointAtLength, so
dots always sit on the drawn track.

Files per race, next to laps-*.json:
  pos.json    {"hz": 1, "chunk": 10, "t": [seconds from lights out when the leader finished lap 0, 1, 2 ...], "fit": rms}
  pos-K.json  {"from": first sample index, "cars": {"VER": [s * 10000 or null, ...]}} for laps 10K .. 10K+10
Chunked like laps-K.json so the page only fetches what has been revealed.
"""

import datetime as dt
import json
import math
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

API = "https://api.openf1.org/v1/"
FIRST_YEAR = 2023
CHUNK = 10
SCALE = 10000


def fetch(path, **params):
    url = API + path + "?" + urllib.parse.urlencode(params)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                return json.loads(r.read())
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt * 2)


def _t(s):
    return dt.datetime.fromisoformat(s).timestamp() if s else None


def path_points(d):
    """The outline's points from an 'M x y L x y ... Z' path, closed."""
    nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", d)]
    pts = np.array(list(zip(nums[0::2], nums[1::2])))
    if np.hypot(*(pts[0] - pts[-1])) > 1e-9:
        pts = np.vstack([pts, pts[:1]])
    return pts


def _cum(pts):
    return np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])


def resample(pts, n):
    c = _cum(pts)
    u = np.linspace(0, c[-1], n, endpoint=False)
    return np.column_stack([np.interp(u, c, pts[:, 0]), np.interp(u, c, pts[:, 1])])


def fit(trace, outline, n=256):
    """Best similarity transform (rotation or reflection, scale, offset) taking a one-lap trace onto the outline.

    Returns (f, rms) where f maps an (m, 2) array into outline coordinates and rms is in outline units."""
    O = resample(outline, n)
    P = resample(np.vstack([trace, trace[:1]]), n)
    mo, mp = O.mean(0), P.mean(0)
    O0, P0 = O - mo, P - mp
    best = None
    for Q in (P0, P0[::-1]):
        for j in range(n):
            A = np.roll(Q, j, axis=0)
            U, S, Vt = np.linalg.svd(A.T @ O0)
            R = U @ Vt  # orthogonal, may reflect: OpenF1's y axis can point either way
            k = S.sum() / (A ** 2).sum()
            err = np.sqrt((((k * A @ R) - O0) ** 2).sum(1).mean())
            if best is None or err < best[0]:
                best = (err, R, k)
    err, R, k = best
    return (lambda X: k * (np.asarray(X, float) - mp) @ R + mo), float(err)


def project(points, outline):
    """Fraction along the outline (0..1, in path order) of the nearest point to each of points."""
    a, b = outline[:-1], outline[1:]
    ab = b - a
    L = np.hypot(*ab.T)
    c = _cum(outline)
    out = np.empty(len(points))
    for i in range(0, len(points), 4000):
        P = points[i:i + 4000, None, :]
        u = np.clip(((P - a) * ab).sum(-1) / np.maximum(L ** 2, 1e-12), 0, 1)
        d = ((a + u[..., None] * ab - P) ** 2).sum(-1)
        j = d.argmin(1)
        out[i:i + 4000] = (c[j] + u[np.arange(len(j)), j] * L[j]) / c[-1]
    return out % 1


def lap_ends(laps):
    """{driver_number: {lap: epoch seconds the lap ended}} and the race start, from OpenF1 /laps rows."""
    by = {}
    for r in laps:
        by.setdefault(r["driver_number"], {})[r["lap_number"]] = r
    ends, starts = {}, []
    for n, rows in by.items():
        e = {}
        for L, r in rows.items():
            nxt = rows.get(L + 1)
            if nxt and nxt.get("date_start"):
                e[L] = _t(nxt["date_start"])
            elif r.get("date_start") and r.get("lap_duration"):
                e[L] = _t(r["date_start"]) + r["lap_duration"]
        ends[n] = e
        if 1 in rows:
            s = _t(rows[1].get("date_start"))
            if s is None and 1 in e and rows[1].get("lap_duration"):
                s = e[1] - rows[1]["lap_duration"]
            if s is not None:
                starts.append(s)
    return ends, (min(starts) if starts else None)


def leader_times(ends, start, last):
    """Seconds from the start at which the leader completed laps 0..last (lap 0 = lights out)."""
    T = [0.0]
    for L in range(1, last + 1):
        xs = [e[L] for e in ends.values() if L in e]
        if not xs:
            break
        T.append(max(min(xs) - start, T[-1] + 1))
    return T


def find_session(year, date, get=fetch):
    want = dt.date.fromisoformat(date[:10])
    for s in get("sessions", year=year, session_name="Race"):
        d = dt.date.fromisoformat(s["date_start"][:10])
        if abs((d - want).days) <= 1:
            return s["session_key"]
    return None


def _trace_lap(loc, ends, n, laps_try=(8, 12, 16, 5, 20)):
    """One clean lap of x/y for driver n, for fitting."""
    e = ends.get(n, {})
    for L in laps_try:
        if L in e and L - 1 in e:
            m = (loc[:, 0] >= e[L - 1]) & (loc[:, 0] < e[L])
            if m.sum() > 100:
                return loc[m, 1:3]
    return None


def race_positions(year, date, outline_d, codes, last, get=fetch, hz=1):
    """Everything pos.json and pos-K.json need, or None when OpenF1 has nothing for the race."""
    key = find_session(year, date, get)
    if key is None:
        return None
    num2code = {d["driver_number"]: d["name_acronym"] for d in get("drivers", session_key=key)}
    ends, start = lap_ends(get("laps", session_key=key))
    if start is None:
        return None
    T = leader_times(ends, start, last)
    outline = path_points(outline_d)
    locs = {}
    for n, code in num2code.items():
        if codes and code not in codes:
            continue
        rows = [r for r in get("location", session_key=key, driver_number=n) if r["x"] or r["y"]]
        if rows:
            locs[code] = (n, np.array([[_t(r["date"]), r["x"], r["y"]] for r in rows]))
    if not locs:
        return None
    # fit on whoever has the most data, trying a few laps; one transform serves every car
    best = None
    for code, (n, loc) in sorted(locs.items(), key=lambda kv: -len(kv[1][1]))[:3]:
        tr = _trace_lap(loc, ends, n)
        if tr is not None:
            f, err = fit(tr, outline)
            if best is None or err < best[1]:
                best = (f, err)
    if best is None:
        return None
    f, err = best
    grid = start + np.arange(0, T[-1] + 1e-9, 1 / hz)
    cars = {}
    for code, (n, loc) in locs.items():
        loc = loc[np.argsort(loc[:, 0])]
        s = np.unwrap(project(f(loc[:, 1:3]), outline) * 2 * math.pi) / (2 * math.pi)
        v = np.interp(grid, loc[:, 0], s) % 1
        # no sample within 5 s either side: unknown (garage, retired, data gap)
        idx = np.clip(np.searchsorted(loc[:, 0], grid), 1, len(loc) - 1)
        near = np.minimum(np.abs(loc[idx, 0] - grid), np.abs(loc[idx - 1, 0] - grid))
        q = np.round(v * SCALE).astype(int) % SCALE
        cars[code] = [int(x) if ok else None for x, ok in zip(q, near <= 5)]
    return dict(hz=hz, T=[round(x, 1) for x in T], fit=round(err, 2), cars=cars)


def chunks(pos, size=CHUNK):
    T, hz = pos["T"], pos["hz"]
    last = len(T) - 1
    n = len(next(iter(pos["cars"].values())))
    for k in range(0, max(last, 1), size):
        i0 = max(int(math.floor(T[k] * hz)), 0)
        i1 = min(int(math.ceil(T[min(k + size, last)] * hz)), n - 1)
        yield k // size, dict(chunk=k // size, **{"from": i0}, cars={c: v[i0:i1 + 1] for c, v in pos["cars"].items()})


def write_race(pos, d):
    d = Path(d)
    d.mkdir(parents=True, exist_ok=True)
    for k, c in chunks(pos):
        (d / f"pos-{k}.json").write_text(json.dumps(c, separators=(",", ":")), encoding="utf8")
    (d / "pos.json").write_text(json.dumps(dict(hz=pos["hz"], chunk=CHUNK, t=pos["T"], fit=pos["fit"]), separators=(",", ":")), encoding="utf8")


def write_positions(races, out_dir, tracks, max_new=4, max_fit=4.0, get=fetch, log=print, meta_dir=None):
    """Add pos files for up to max_new races (2023+) that don't have them yet. Never raises.

    meta_dir holds races/<slug>/meta.json (for the driver list) when out_dir is a separate store."""
    done = 0
    for r in sorted(races, key=lambda r: (-r["year"], -r["round"])):
        if done >= max_new:
            break
        d = Path(out_dir) / "races" / r["slug"]
        if r["year"] < FIRST_YEAR or not r.get("hasLaps") or not r.get("laps") or (d / "pos.json").exists() or (d / "pos.none").exists():
            continue
        outline = tracks.get(r["circuit"])
        if not outline:
            continue
        try:
            m = Path(meta_dir or out_dir) / "races" / r["slug"] / "meta.json"
            meta = json.loads(m.read_text(encoding="utf8")) if m.exists() else {}
            codes = {x["code"] for x in meta.get("drivers", [])}
            pos = race_positions(r["year"], r["date"], outline, codes, r["laps"], get=get)
        except Exception as e:
            log(f"positions {r['slug']}: {e!r}")
            continue
        done += 1
        if pos is None or pos["fit"] > max_fit:
            log(f"positions {r['slug']}: skipped ({'no data' if pos is None else 'fit ' + str(pos['fit'])})")
            d.mkdir(parents=True, exist_ok=True)
            (d / "pos.none").write_text("", encoding="utf8")
            continue
        write_race(pos, d)
        log(f"positions {r['slug']}: {len(pos['cars'])} cars, fit {pos['fit']}")
    return done


def copy_into(store, out_dir):
    """Copy every race's pos files from a persistent store into a fresh export."""
    import shutil

    n = 0
    for f in Path(store).glob("races/*/pos*.json"):
        dst = Path(out_dir) / "races" / f.parent.name
        if dst.is_dir():
            shutil.copy2(f, dst / f.name)
            n += 1
    return n


def site_tracks():
    return json.loads((Path(__file__).resolve().parents[1] / "site" / "src" / "tracks.json").read_text(encoding="utf8"))


if __name__ == "__main__":
    # python -m site_export.positions <site data dir> [max races] [slug ...]: backfill pos files from OpenF1
    import sys

    out = Path(sys.argv[1])
    races = json.loads((out / "index.json").read_text(encoding="utf8"))["races"]
    if len(sys.argv) > 3:
        races = [r for r in races if r["slug"] in sys.argv[3:]]
    write_positions(races, out, site_tracks(), max_new=int(sys.argv[2]) if len(sys.argv) > 2 else 999)
