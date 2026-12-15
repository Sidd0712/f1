"""Circuit outlines as SVG paths, from the MIT-licensed bacinger/f1-circuits GeoJSON."""

import json
import math
import unicodedata
from pathlib import Path

IDS = [
    ("albert park", "au-1953"), ("enzo e dino ferrari", "it-1953"), ("mugello", "it-1914"), ("monza", "it-1922"), ("hermanos rodriguez", "mx-1962"),
    ("algarve", "pt-2008"), ("jose carlos pace", "br-1940"), ("bahrain", "bh-2002"), ("baku", "az-2016"), ("villeneuve", "ca-1978"),
    ("zandvoort", "nl-1948"), ("paul ricard", "fr-1969"), ("catalunya", "es-1991"), ("monaco", "mc-1929"), ("spa-francorchamps", "be-1925"),
    ("americas", "us-2012"), ("hockenheim", "de-1932"), ("hungaroring", "hu-1986"), ("istanbul", "tr-2005"), ("jeddah", "sa-2021"),
    ("las vegas", "us-2023"), ("losail", "qa-2004"), ("lusail", "qa-2004"), ("madring", "es-2026"), ("marina bay", "sg-2008"),
    ("miami", "us-2022"), ("nurburgring", "de-1927"), ("red bull ring", "at-1969"), ("sepang", "my-1999"), ("shanghai", "cn-2004"),
    ("silverstone", "gb-1948"), ("sochi", "ru-2014"), ("suzuka", "jp-1962"), ("yas marina", "ae-2009"),
]


def _plain(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def circuit_id(name):
    n = _plain(name)
    return next((cid for key, cid in IDS if key in n), None)


def mercator(lon, lat):
    """Web Mercator in world units: x and y run 0..1, y downwards, as map tiles use."""
    y = math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
    return (lon + 180) / 360, (1 - y / math.pi) / 2


def geojson_fit(coords, width=300, height=170, pad=10):
    """The outline as an SVG path in a width x height box, and [k, ax, ay] with svg = (ax + k*x, ay + k*y) for Mercator x, y.

    The transform lets the site lay satellite tiles under the same path."""
    pts = [mercator(c[0], c[1]) for c in coords]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    span = max(max(xs) - min(xs), 1e-12), max(max(ys) - min(ys), 1e-12)
    k = min((width - 2 * pad) / span[0], (height - 2 * pad) / span[1])
    ax = (width - k * span[0]) / 2 - k * min(xs)
    ay = (height - k * span[1]) / 2 - k * min(ys)
    seg = [f"{ax + k * x:.1f} {ay + k * y:.1f}" for x, y in pts]
    return "M" + " L".join(seg) + " Z", [k, ax, ay]


def geojson_to_path(coords, width=300, height=170, pad=10):
    return geojson_fit(coords, width, height, pad)[0]


def _coords(f):
    geom = json.loads(Path(f).read_text(encoding="utf8"))["features"][0]["geometry"]
    return geom["coordinates"][0] if geom["type"] == "MultiLineString" else geom["coordinates"]


def build_tracks(geo_dir, circuit_names, with_geo=False):
    out, geo, missing = {}, {}, []
    for name in sorted(set(circuit_names)):
        cid = circuit_id(name)
        f = Path(geo_dir) / f"{cid}.geojson" if cid else None
        if not f or not f.exists():
            missing.append(name)
            continue
        out[name], geo[name] = geojson_fit(_coords(f))
    return (out, geo, missing) if with_geo else (out, missing)


if __name__ == "__main__":
    # python -m site_export.tracks <f1-circuits/circuits>: rebuild site/src/tracks.json and trackgeo.json for the circuits already listed
    import sys

    src = Path(__file__).resolve().parents[1] / "site" / "src"
    names = list(json.loads((src / "tracks.json").read_text(encoding="utf8")))
    paths, geo, missing = build_tracks(sys.argv[1], names, with_geo=True)
    (src / "tracks.json").write_text(json.dumps(paths, ensure_ascii=False), encoding="utf8")
    (src / "trackgeo.json").write_text(json.dumps(geo, indent=1, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"{len(paths)} circuits, missing: {missing}")
