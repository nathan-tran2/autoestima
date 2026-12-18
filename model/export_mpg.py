"""Fuel economy for the ownership-cost estimate: public/data/mpg.json.

    python model/export_mpg.py path/to/msrp.csv

Same dataset and naming as the new-price table (Car Features and MSRP, 2001-2017; model/msrp_join.py),
so the browser finds a car's MPG with the same matching it uses for its price when new.
Per make, model and year: median city and highway MPG across trims, and whether it's electric.
"""
import sys, json
from pathlib import Path
import pandas as pd
from msrp_join import norm
OUT = Path(__file__).resolve().parents[1] / "public" / "data" / "mpg.json"
d = pd.read_csv(sys.argv[1]); d = d[d.Year >= 2001]
d["mk"] = d.Make.map(norm); d["md"] = d.Model.map(norm)
d["ev"] = d["Engine Fuel Type"].astype(str).str.contains("electric")
# a few rows carry impossible values (e.g. 354 highway MPG for a gas car); drop them
d = d[(d.ev) | ((d["city mpg"].between(5, 60)) & (d["highway MPG"].between(8, 70)))]
out = {}
for (mk, md, y), g in d.groupby(["mk", "md", "Year"]):
    out.setdefault(mk, {}).setdefault(md, {})[str(int(y))] = [int(g["city mpg"].median()), int(g["highway MPG"].median()), int(g.ev.mean() > 0.5)]
OUT.write_text(json.dumps(out, separators=(",", ":")))
print("models", sum(len(v) for v in out.values()), "KB", round(OUT.stat().st_size / 1e3))
