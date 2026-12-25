"""What OpenF1's feeds add to a race: the stewards, the pit stops, the cost of traffic and where pole was won.

    python -m site_export.trackside site/public/data            # what the site build runs
    python -m site_export.trackside site/public/data --only 2025-08 --refetch

Every finished race since 2023 becomes one small record, kept in site_export/trackside/<year>.json, so a build only asks
OpenF1 for races it hasn't seen. A race that can't be fetched is skipped and tried again on the next build.

stewards.json   every incident the stewards named in a Grand Prix, and what came of it
pits.json       per season and team: stationary times (2025 onwards; before that OpenF1 has few or none)
traffic.json    per circuit: seconds a lap lost running within a second of the car ahead
pole.json       per circuit and year: the gap between the two quickest qualifying laps, all the way round
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import median

import numpy as np

HERE = Path(__file__).parent / "trackside"
API = "https://api.openf1.org/v1/"
FIRST = 2023          # OpenF1 starts here
STOPS_FROM = 2025     # stationary times are too patchy before this


def when(s: str) -> datetime:
    d = datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def get(path: str, tries: int = 5) -> list:
    url = API + path.replace(">", "%3E").replace("<", "%3C")
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                out = json.load(r)
            time.sleep(0.5)
            return out if isinstance(out, list) else []
        except urllib.error.HTTPError as e:
            if e.code == 404:  # "No results found."
                return []
            if e.code not in (429, 500, 502, 503, 504):
                raise
        except (TimeoutError, urllib.error.URLError, ConnectionError):
            pass
        time.sleep(2 + 3 * i)
    raise OSError(f"OpenF1 did not answer: {path}")


# ---------------------------------------------------------------- stewards

def reason(text: str) -> str | None:
    """'… UNDER INVESTIGATION - CAUSING A COLLISION (15:04:11)' -> 'CAUSING A COLLISION'"""
    t = re.sub(r"\s*\(\d+:\d+:\d+\)\s*$", "", text)
    t = re.sub(r"^FIA STEWARDS:\s*", "", t).replace("PENALTY SERVED - ", "")
    parts = re.split(r"\s+[-–]\s+", t)
    return re.sub(r"^MULTIPLE ", "", " - ".join(parts[1:]).strip()) or None if len(parts) > 1 else None


def penalty(text: str) -> str | None:
    if "PENALTY FOR CAR" not in text and not re.search(r"(REPRIMAND|DISQUALIFI|WARNING) (?:FOR|OF)? ?CAR", text):
        return None
    m = re.search(r"(\d+) SECOND (TIME|STOP)", text)
    if m:
        return m[1] + ("s" if m[2] == "TIME" else "s stop")
    m = re.search(r"(\d+) PLACE", text)
    if m:
        return f"{m[1]} places"
    for word, out in (("DRIVE THROUGH", "drive-through"), ("STOP AND GO", "stop-go"), ("STOP/GO", "stop-go"), ("REPRIMAND", "reprimand"), ("DISQUALIF", "disqualified"), ("WARNING", "warning")):
        if word in text:
            return out
    return "penalty"


def incidents(messages: list[dict]) -> tuple[list[dict], list[list]]:
    """Race control messages -> one row per incident, and laps deleted per corner."""
    rows: list[dict] = []
    deleted: dict[int, int] = defaultdict(int)
    for m in sorted(messages, key=lambda m: m["date"]):
        t = m.get("message") or ""
        d = re.search(r"DELETED - TRACK LIMITS AT TURN (\d+)", t)
        if d:
            deleted[int(d[1])] += 1
            continue
        cars = re.findall(r"\d+ \((\w{3})\)", t)
        if not t.startswith("FIA STEWARDS") or not cars or "PENALTY SERVED" in t:
            continue
        why, pen = reason(t), penalty(t)
        tag = re.search(r"\((\d+:\d+:\d+)\)", t)
        turn = re.search(r"TURN (\d+)", t)
        turn, tag = (int(turn[1]) if turn else None), (tag[1] if tag else None)

        def same(r: dict) -> bool:
            if pen:
                if cars[0] not in r["cars"] or cars[0] in r["pen"]:
                    return False
            elif set(cars) != set(r["cars"]) or r["out"] in ("penalty", "clear"):
                return False
            if tag and r["tag"]:
                return tag == r["tag"]
            return not (turn and r["turn"] and turn != r["turn"]) and not (why and r["why"] and why != r["why"])

        row = next((r for r in reversed(rows) if same(r)), None)
        if row is None:
            row = dict(lap=m.get("lap_number"), turn=turn, cars=cars, why=None, out="open", pen={}, tag=tag)
            rows.append(row)
        row["why"] = why or row["why"]
        row["turn"] = row["turn"] or turn
        row["tag"] = row["tag"] or tag
        if pen:
            row["out"] = "penalty"
            row["pen"][cars[0]] = pen
        elif "NO FURTHER" in t:
            row["out"] = "clear"
        elif "AFTER THE" in t:
            row["out"] = "later"
    for r in rows:
        del r["tag"]
    return rows, sorted([k, v] for k, v in deleted.items())


# ---------------------------------------------------------------- pit stops

def stops(pit: list[dict], messages: list[dict], who: dict[int, dict]) -> list[list]:
    """[driver, team, lap, seconds stationary], without stops where a time penalty was served."""
    served = defaultdict(list)
    for m in messages:
        r = re.search(r"PENALTY SERVED - .*FOR CAR (\d+)", m.get("message") or "")
        if r and m.get("lap_number") is not None:
            served[int(r[1])].append(m["lap_number"])
    out = []
    for p in pit:
        s, lap, d = p.get("stop_duration"), p.get("lap_number"), who.get(p["driver_number"])
        # over 15s is a repair, a penalty or a red flag, and laps 1-2 are damage from the start
        if not s or not d or not lap or lap <= 2 or s > 15 or any(lap - 1 <= n <= lap + 8 for n in served[p["driver_number"]]):
            continue
        out.append([d["name_acronym"], d["team_name"], lap, s])
    return out


# ---------------------------------------------------------------- traffic

def traffic(gaps: list[dict], laps: list[dict], stints: list[dict]) -> list[float] | None:
    """[seconds a lap lost under 1s behind another car, standard error, laps used] against running 3s+ clear.

    Compares laps of the same driver on the same set of tyres, allowing for fuel and tyre age. Green laps only."""
    iv = defaultdict(list)
    for x in gaps:
        if isinstance(x.get("interval"), (int, float)):
            iv[x["driver_number"]].append((when(x["date"]).timestamp(), x["interval"]))
    iv = {d: np.array(sorted(v)) for d, v in iv.items()}
    on = {(s["driver_number"], n): (s["stint_number"], n - s["lap_start"]) for s in stints if s.get("lap_start") and s.get("lap_end")
          for n in range(s["lap_start"], s["lap_end"] + 1)}
    med = defaultdict(list)
    for l in laps:
        if l.get("lap_duration"):
            med[l["lap_number"]].append(l["lap_duration"])
    if not med:
        return None
    med = {n: median(v) for n, v in med.items()}
    base = median(med.values())
    groups = defaultdict(list)
    for l in laps:
        d, n, t = l["driver_number"], l["lap_number"], l.get("lap_duration")
        if not t or not l.get("date_start") or n < 4 or (d, n) not in on or d not in iv:
            continue
        stint, age = on[d, n]
        a = when(l["date_start"]).timestamp()
        v = iv[d]
        g = v[(v[:, 0] >= a) & (v[:, 0] < a + t), 1]
        if len(g) < 5 or med[n] > base * 1.03 or t > base * 1.04 or l.get("is_pit_out_lap") or age < 1:
            continue
        if (d, n + 1) in on and on[d, n + 1][0] != stint:
            continue
        m = float(np.median(g))
        if m > 0:  # the leader has nobody ahead
            groups[d, stint].append((n, age ** 2, m < 1, 1 <= m < 2, 2 <= m < 3, t))
    packs = []
    for v in groups.values():
        if len(v) >= 6:
            a = np.array(v, float)
            packs.append(a - a.mean(0))
    if len(packs) < 8 or sum(abs(p[:, 2]).sum() > 0 for p in packs) < 5:
        return None

    def fit(ps):
        a = np.vstack(ps)
        return np.linalg.lstsq(a[:, :5], a[:, 5], rcond=None)[0][2]

    rng = np.random.default_rng(0)
    boot = [fit([packs[i] for i in rng.integers(0, len(packs), len(packs))]) for _ in range(200)]
    return [round(float(fit(packs)), 3), round(float(np.std(boot)), 3), sum(len(p) for p in packs)]


# ---------------------------------------------------------------- pole

POINTS = 160


def last_laps(result: list[dict], laps: list[dict], n: int = 2) -> list[dict]:
    """The lap that set each of the first n places in qualifying."""
    out = []
    for r in sorted((r for r in result if isinstance(r.get("position"), int)), key=lambda r: r["position"])[:n]:
        d = r["duration"] if isinstance(r["duration"], list) else [r["duration"]]
        d = [x for x in d if x]
        hit = [l for l in laps if d and l["driver_number"] == r["driver_number"] and l.get("lap_duration") and abs(l["lap_duration"] - d[-1]) < 0.0015]
        if hit and hit[0].get("date_start") and all(hit[0].get(f"duration_sector_{k}") for k in (1, 2, 3)):
            out.append(hit[0])
    return out


def _arrays(lap: dict, loc: list[dict], car: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    t0 = when(lap["date_start"])
    t = lambda r: (when(r["date"]) - t0).total_seconds()  # noqa: E731
    a = np.array([(t(r), r["x"] / 10, r["y"] / 10) for r in loc if r["x"] or r["y"]], float)
    b = np.array([(t(r), r["speed"], r["throttle"]) for r in car], float)
    return tuple(z[np.unique(z[:, 0], return_index=True)[1]] for z in (a, b))


def frozen(a: np.ndarray, b: np.ndarray, end: float) -> bool:
    """The feed sometimes stops updating mid-lap: throttle then reads 104, or position and speed stand still."""
    a, b = a[(a[:, 0] > 0) & (a[:, 0] < end)], b[(b[:, 0] > 0) & (b[:, 0] < end)]
    if len(a) < end * 2.5 or len(b) < end * 2.5 or (b[:, 2] > 100).any():
        return True
    if np.diff(a[:, 0]).max() > 1.5 or np.diff(b[:, 0]).max() > 1.5:
        return True
    step = np.hypot(*np.diff(a[:, 1:], axis=0).T)
    still = run = 0
    for x in step:
        run = run + 1 if x < 0.5 else 0
        still = max(still, run)
    return still >= 4


def _project(a: np.ndarray, p: np.ndarray, d: np.ndarray) -> np.ndarray:
    """Position samples -> (time, distance along the pole lap's path)."""
    out, at = [], 0
    for k, (t, x, y) in enumerate(a):
        lo, hi = (0, min(len(p), 1500)) if k == 0 else (max(0, at - 50), min(len(p), at + 400))
        at = lo + int(((p[lo:hi, 0] - x) ** 2 + (p[lo:hi, 1] - y) ** 2).argmin())
        out.append((t, d[at]))
    o = np.array(out)
    return o[np.r_[True, np.diff(np.maximum.accumulate(o[:, 1])) > 0.5]]


def _curve(end: float, b: np.ndarray, o: np.ndarray, win: float = 2.0) -> tuple[np.ndarray, np.ndarray, float]:
    """Time -> distance, with the speed trace giving the shape and the positions holding it in place."""
    t = np.arange(-2, end + 2, 0.02)
    best = None
    ok = (o[:, 0] > -2) & (o[:, 0] < end + 2)
    tt = o[ok, 0]
    w = np.exp(-0.5 * ((t[::10, None] - tt[None]) / win) ** 2)
    w /= w.sum(1, keepdims=True)
    mu = (w * tt).sum(1)
    var = (w * (tt - mu[:, None]) ** 2).sum(1)
    for lag in np.arange(-0.4, 0.41, 0.04):
        v = np.interp(t + lag, b[:, 0], b[:, 1]) / 3.6
        d = np.r_[0, np.cumsum((v[1:] + v[:-1]) / 2 * 0.02)]
        r = o[ok, 1] - np.interp(tt, t, d)
        mr = (w * r).sum(1)
        g = mr + (w * (tt - mu[:, None]) * (r - mr[:, None])).sum(1) / var * (t[::10] - mu)
        e = float(np.std(r - np.interp(tt, t[::10], g)))
        if best is None or e < best[0]:
            best = (e, float(lag), d + np.interp(t, t[::10], g))
    return t, np.maximum.accumulate(best[2]), best[1]


def fading(b: np.ndarray, end: float, least: float = 10) -> list[tuple[float, float]]:
    """Times (from, to) where the car slows by `least` km/h or more with the throttle still flat."""
    b = b[(b[:, 0] > 0) & (b[:, 0] < end)]
    t, v, flat = b[:, 0], b[:, 1], b[:, 2] >= 0.98 * np.percentile(b[:, 2], 95)
    out, i = [], 0
    while i < len(t):
        if not flat[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(t) and flat[j + 1]:
            j += 1
        e = j - 1  # braking may have begun between the last two samples
        if e - i > 6:
            k = i + int(v[i:e + 1].argmax())
            if v[k] - v[e] >= least:
                out.append((float(t[k]), float(t[e])))
        i = j + 1
    return out


def pole(laps: list[dict], tel: list[tuple[list, list]], who: dict[int, dict]) -> dict | None:
    """The two quickest laps as a gap all the way round, tied to the official sector times."""
    from scipy.interpolate import CubicSpline
    if len(laps) < 2:
        return None
    raw = [_arrays(l, *x) for l, x in zip(laps, tel) if len(x[0]) > 50 and len(x[1]) > 50]
    if len(raw) < 2 or any(frozen(a, b, l["lap_duration"]) for (a, b), l in zip(raw, laps)):
        return None
    a0 = raw[0][0]
    grid = np.arange(a0[0, 0], a0[-1, 0], 0.01)
    path = CubicSpline(a0[:, 0], a0[:, 1:])(grid)
    dist = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
    curves = [_curve(l["lap_duration"], b, _project(a, path, dist)) for l, (a, b) in zip(laps, raw)]
    official = np.array([np.cumsum([0] + [l[f"duration_sector_{k}"] for k in (1, 2, 3)]) for l in laps])
    lines = np.array([np.interp(o, c[0], c[1]) for o, c in zip(official, curves)]).mean(0)
    s = np.linspace(lines[0], lines[3], POINTS + 1)
    at = []
    for o, c in zip(official, curves):
        off = o - np.interp(lines, c[1], c[0])
        if np.abs(np.diff(off)).max() > 0.35:  # telemetry and timing disagree: don't draw it
            return None
        at.append(np.interp(s, c[1], c[0]) + np.interp(s, lines, off))
    gap = at[1] - at[0]
    v = [np.interp(t, b[:, 0] - c[2], b[:, 1]) for t, (_, b), c in zip(at, raw, curves)]
    xy = np.array([np.interp(s, dist, path[:, i]) for i in (0, 1)])
    lo = xy.min(1, keepdims=True)
    xy = (xy - lo) / (xy - lo).max() * 1000
    t0 = at[0]
    fade = [[int(np.searchsorted(t0, x)), int(np.searchsorted(t0, y))] for x, y in fading(raw[0][1], laps[0]["lap_duration"])]
    return dict(
        who=[who[l["driver_number"]]["name_acronym"] for l in laps], team=[who[l["driver_number"]]["team_name"] for l in laps],
        time=[l["lap_duration"] for l in laps], sec=[round(float(x), 3) for x in np.diff(official[1] - official[0])],
        lines=[int(np.searchsorted(s, x)) for x in lines[1:3]], km=round(float(lines[3] - lines[0]) / 1000, 2),
        x=np.rint(xy[0]).astype(int).tolist(), y=np.rint(1000 * np.ptp(xy[1]) / 1000 - xy[1]).astype(int).tolist(),
        gap=[round(float(g), 2) for g in gap], v=[np.rint(z).astype(int).tolist() for z in v], fade=fade)


# ---------------------------------------------------------------- one race, all races

def record(race_key: int, quali_key: int | None, fetch=get) -> dict:
    who = {d["driver_number"]: d for d in fetch(f"drivers?session_key={race_key}")}
    msgs = fetch(f"race_control?session_key={race_key}")
    laps = fetch(f"laps?session_key={race_key}")
    if not msgs or not laps:
        raise OSError("no race data yet")
    rows, deleted = incidents(msgs)
    out = dict(incidents=rows, deleted=deleted, stops=stops(fetch(f"pit?session_key={race_key}"), msgs, who),
               traffic=traffic(fetch(f"intervals?session_key={race_key}"), laps, fetch(f"stints?session_key={race_key}")), pole=None)
    if quali_key:
        q = last_laps(fetch(f"session_result?session_key={quali_key}"), fetch(f"laps?session_key={quali_key}"))
        tel = []
        for l in q:
            a = when(l["date_start"])
            f = lambda t: t.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]  # noqa: E731
            span = f"session_key={quali_key}&driver_number={l['driver_number']}&date>{f(a - timedelta(seconds=3))}&date<{f(a + timedelta(seconds=l['lap_duration'] + 3))}"
            tel.append((fetch("location?" + span), fetch("car_data?" + span)))
        out["pole"] = pole(q, tel, {d["driver_number"]: d for d in fetch(f"drivers?session_key={quali_key}")})
    return out


def finished_races(index: dict, year: int, now: datetime, fetch=get) -> dict[str, tuple[int, int | None]]:
    """slug -> (race session, qualifying session), matching OpenF1's sessions to our rounds by date."""
    dates = {}
    for c in index["calendar"]:
        if c["year"] == year and c["sessions"].get("race"):
            dates[f"{year}-{c['round']:02d}"] = when(c["sessions"]["race"].replace("Z", "+00:00")).date()
    for r in index["races"]:
        if r["year"] == year:
            dates[r["slug"]] = datetime.fromisoformat(r["date"][:10]).date()
    sessions = [s for s in fetch(f"sessions?year={year}") if not s.get("is_cancelled")]
    quali = {s["meeting_key"]: s["session_key"] for s in sessions if s["session_name"] == "Qualifying"}
    out = {}
    for s in sessions:
        if s["session_name"] != "Race" or when(s["date_end"]) > now - timedelta(hours=6):
            continue
        slug = min(dates, key=lambda k: abs((dates[k] - when(s["date_start"]).date()).days), default=None)
        if slug and abs((dates[slug] - when(s["date_start"]).date()).days) <= 1:
            out[slug] = (s["session_key"], quali.get(s["meeting_key"]))
    return out


def read(folder: Path = HERE) -> dict[str, dict]:
    return {k: v for f in sorted(folder.glob("20*.json")) for k, v in json.loads(f.read_text(encoding="utf8")).items()}


def save(recs: dict[str, dict], folder: Path = HERE) -> None:
    folder.mkdir(exist_ok=True)
    for y in sorted({k[:4] for k in recs}):
        rows = [f"{json.dumps(k)}:{json.dumps(recs[k], ensure_ascii=False, separators=(',', ':'))}" for k in sorted(recs) if k[:4] == y]
        (folder / f"{y}.json").write_text("{\n" + ",\n".join(rows) + "\n}\n", encoding="utf8")


def quartile(v: list[float], q: float) -> float:
    return round(float(np.percentile(v, q)), 2)


def assemble(recs: dict[str, dict], where: dict[str, str], names: dict[str, str]) -> dict[str, object]:
    """Per-race records -> the files the site reads. where: slug -> circuit location id; names: code -> driver."""
    stew = {}
    for k, r in recs.items():
        stew[k] = dict(deleted=r["deleted"], rows=[[i["lap"], i["turn"], i["cars"], i["why"], i["out"], i["pen"]] for i in r["incidents"]])
    pits: dict[str, dict] = {}
    for y in sorted({k[:4] for k in recs if int(k[:4]) >= STOPS_FROM}):
        teams, crew, all_, have = defaultdict(list), defaultdict(set), [], 0
        races = [k for k in recs if k[:4] == y]
        for k in races:
            have += bool(recs[k]["stops"])
            for d, team, lap, s in recs[k]["stops"]:
                teams[team].append(s)
                crew[team].add(d)
                all_.append([s, d, team, k, lap])
        rank = sorted(
            (dict(team=t, drivers=sorted(crew[t]), n=len(v), mid=round(median(v), 2), lo=quartile(v, 25), hi=quartile(v, 75), slow=sum(x > 4 for x in v), best=min(v)) for t, v in teams.items() if len(v) >= 10),
            key=lambda r: (r["mid"], r["hi"]))
        if rank:  # nothing to show until crews have ten timed stops
            pits[y] = dict(races=len(races), timed=have, best=sorted(all_)[:8], teams=rank)
    cost: dict[str, dict] = {}
    for era, ok in (("old", lambda y: y < 2026), ("new", lambda y: y >= 2026)):
        by = defaultdict(list)
        for k, r in recs.items():
            if r["traffic"] and k in where and ok(int(k[:4])):
                by[where[k]].append((k, r["traffic"]))
        for loc, v in by.items():
            # each race counts by how sure it is; races also differ from each other, so the spread between them widens the range
            m, se = np.array([x[1][0] for x in v]), np.maximum([x[1][1] for x in v], 0.03)
            tau2 = max(0.0, float(np.var(m, ddof=1) - np.mean(se ** 2))) if len(v) > 1 else 0.0
            w = 1 / (se ** 2 + tau2)
            c, e = float((w * m).sum() / w.sum()), float(w.sum() ** -0.5)
            cost.setdefault(loc, {})[era] = dict(cost=round(c, 2), lo=round(c - 1.645 * e, 2), hi=round(c + 1.645 * e, 2), years=sorted(int(x[0][:4]) for x in v))
    poles = defaultdict(list)
    for k in sorted(recs, reverse=True):
        if recs[k]["pole"] and k in where:
            poles[where[k]].append(dict(slug=k, name=[names.get(c, c) for c in recs[k]["pole"]["who"]], **recs[k]["pole"]))
    return {"stewards.json": dict(names=names, races=stew), "pits.json": dict(names=names, seasons=pits), "traffic.json": cost, "pole.json": dict(poles)}


def update(data: Path, only: str | None = None, refetch: bool = False, folder: Path = HERE, fetch=get) -> dict[str, dict]:
    index = json.loads((data / "index.json").read_text(encoding="utf8"))
    recs, now, down = read(folder), datetime.now(timezone.utc), 0
    for year in range(FIRST, now.year + 1):
        if only and not only.startswith(str(year)):
            continue
        # a season already on file in full needs no questions asked
        rounds = {f"{year}-{c['round']:02d}" for c in index["calendar"] if c["year"] == year and when((c["sessions"].get("race") or "2999-01-01T00:00:00Z").replace("Z", "+00:00")) < now}
        rounds |= {r["slug"] for r in index["races"] if r["year"] == year}
        if rounds <= set(recs) and not refetch:
            continue
        try:
            races = finished_races(index, year, now, fetch)
        except OSError as e:
            print(year, e)
            continue
        for slug, keys in sorted(races.items()):
            if (slug in recs and not refetch) or (only and slug != only) or down >= 2:  # two in a row unanswered: leave the rest for next time
                continue
            try:
                recs[slug] = record(*keys, fetch=fetch)
                save(recs, folder)
                down = 0
                print(slug, "ok", flush=True)
            except OSError as e:
                down += 1
                print(slug, "skipped:", e, flush=True)
            except (KeyError, ValueError, TypeError, np.linalg.LinAlgError) as e:
                print(slug, "skipped:", repr(e), flush=True)
    return recs


def main(argv: list[str]) -> None:
    data = Path(argv[0])
    only = argv[argv.index("--only") + 1] if "--only" in argv else None
    recs = update(data, only, "--refetch" in argv)
    index = json.loads((data / "index.json").read_text(encoding="utf8"))
    where = {f"{c['year']}-{c['round']:02d}": c.get("circuitId") for c in index["calendar"]}
    where = {k: v for k, v in where.items() if v} | {r["slug"]: r["location"] for r in index["races"]}
    names = {x["code"]: x["name"] for k in sorted(recs) if (data / "races" / k / "meta.json").exists()
             for x in json.loads((data / "races" / k / "meta.json").read_text(encoding="utf8"))["drivers"]}
    for name, obj in assemble(recs, where, names).items():
        (data / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(len(recs), "races with trackside data")


if __name__ == "__main__":
    main(sys.argv[1:])
