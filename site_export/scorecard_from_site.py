"""Build scorecard.json from an already-exported site data folder (each race's meta.json prior and result.json).

Used by the site build when the Databricks export has not written scorecard.json yet. It grades the
walk-forward backtest only; locked pre-race calls come from the export (f1_prediction_ledger).
Usage: python -m site_export.scorecard_from_site site/public/data
"""

import json
import sys
from pathlib import Path

import pandas as pd

from site_export import export as ex
from site_export import scorecard as sc


def from_folder(data):
    data = Path(data)
    idx = json.loads((data / "index.json").read_text(encoding="utf8"))
    entries, rows = [], []
    for r in idx["races"]:
        d = data / "races" / r["slug"]
        if not r.get("hasPrior") or not (d / "meta.json").exists() or not (d / "result.json").exists():
            continue
        meta = json.loads((d / "meta.json").read_text(encoding="utf8"))
        if not meta.get("prior"):
            continue
        res = json.loads((d / "result.json").read_text(encoding="utf8"))
        picks = [dict(driver=x["code"], p=x["p"], baseline=x["baseline"] if x.get("baseline") is not None else 0.0) for x in meta["prior"] if x.get("p") is not None]
        entries.append(dict(year=r["year"], round=r["round"], race=r["race"], picks=picks))
        rows += [dict(Year=r["year"], Round=r["round"], Race=r["race"], EventDate=r["date"], Driver=f["code"], FinalPosition=f["pos"]) for f in res["finish"]]
    results = pd.DataFrame(rows, columns=["Year", "Round", "Race", "EventDate", "Driver", "FinalPosition"])
    return sc.build(None, results, [], backtest=entries)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    out = folder / "scorecard.json"
    if out.exists():
        print("scorecard.json already exported; leaving it")
    else:
        card = from_folder(folder)
        out.write_text(ex.dump(card), encoding="utf8")
        print(f"wrote scorecard.json: {len(card['races'])} graded races")
