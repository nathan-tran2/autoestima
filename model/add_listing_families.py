"""Add common models from our own listings that the Year/Make/Model menus miss (run after export_extras.py).

    python model/add_listing_families.py path/to/used_cars_clean_clean.csv

The menus came from the old app's photo cache, which never had a family for some of the most
listed models (Ram 1500 / 2500 / 3500, Chrysler 200, Mazda3...). Each entry here is a Craigslist
model name, so the menu label maps straight onto a name the price model knows. Years are the
5th-95th percentile of listing years (to skip typos); trims are follow-on words with 10+ listings.
"""
import json, sys
from pathlib import Path
import numpy as np, pandas as pd

OUT = Path(__file__).resolve().parents[1] / "public" / "data"
ADD = {  # make -> [(menu label, craigslist model)]
    "ram": [("1500", "1500"), ("2500", "2500"), ("3500", "3500"), ("5500", "5500")],
    "chrysler": [("200", "200"), ("300", "300")],
    "mazda": [("Mazda3", "mazda3"), ("Mazda6", "mazda6"), ("Mazda5", "mazda5")],
    "fiat": [("500", "500")],
    "tesla": [("Model X", "model x")],
    "volkswagen": [("New Beetle", "new beetle")],
}
TRIM_WORDS = {"4x4", "4wd", "awd", "2wd", "pickup", "truck", "crew", "cab", "quad", "mega", "regular", "sedan", "4d", "2d", "coupe", "hd"}

df = pd.read_csv(sys.argv[1], low_memory=False, usecols=["manufacturer", "model", "year"]).dropna()
veh = json.load(open(OUT / "vehicles.json"))
key = lambda s: str(s).lower().replace("-", " ").strip()
added = []
for mk, items in ADD.items():
    have = {key(f["label"]) for f in veh.get(mk, [])}
    d = df[df.manufacturer == mk]
    for label, model in items:
        if key(label) in have:
            continue
        rows = d[(d.model == model) | d.model.str.startswith(model + " ")]
        if len(rows) < 15:
            continue
        lo, hi = (int(x) for x in np.percentile(rows.year, [5, 95]))
        trims = {}
        for name, g in rows[rows.model != model].groupby("model"):
            t = name[len(model) + 1:]
            if len(g) >= 10 and t and t.split()[0] not in TRIM_WORDS:
                ty = g.year
                trims[t.upper() if len(t) <= 3 else t.title()] = [int(ty.min()), int(ty.max())]
        veh.setdefault(mk, []).append({"label": label, "years": [lo, hi], "count": int(len(rows)), "trims": trims})
        added.append(f"{mk} {label} ({len(rows)} listings, {lo}-{hi}, trims {list(trims)[:5]})")
for mk in ADD:
    veh[mk] = sorted(veh.get(mk, []), key=lambda f: f["label"].lower())
json.dump(veh, open(OUT / "vehicles.json", "w"), separators=(",", ":"))
print("\n".join(added))
