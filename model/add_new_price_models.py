"""Add cars we only know new prices for to the Year/Make/Model menus (run after export_extras.py).

    python model/add_new_price_models.py path/to/msrp.csv

Adds every make that's in the MSRP data but not in our listings (Lamborghini, McLaren, Bentley,
Rolls-Royce, Maserati, Saab...), and, for makes we do have, models with a base price of $60k+ that
our listings don't cover (Audi R8, Nissan GT-R, Ferrari 458 Italia...). Each gets its model years
and typical specs (body, drive, fuel, transmission, cylinders) from the MSRP data, marked np: true.
The site prices these with the retention model (share of the new price a car keeps).
"""
import json, re, sys
from pathlib import Path
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "public" / "data"
d = pd.read_csv(sys.argv[1])
d = d[d.Year >= 2001]  # earlier rows have placeholder prices
veh = json.load(open(OUT / "vehicles.json"))
meta = json.load(open(OUT / "meta.json"))

MAKE_KEY = {"Mercedes-Benz": "mercedes-benz", "Aston Martin": "aston-martin", "Alfa Romeo": "alfa-romeo", "Land Rover": "rover", "Rolls-Royce": "rolls-royce", "HUMMER": "hummer", "FIAT": "fiat"}
key = lambda mk: MAKE_KEY.get(mk, mk.lower())
fam = lambda s: re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()
STYLE = {"Coupe": "coupe", "Convertible": "convertible", "Sedan": "sedan", "4dr SUV": "SUV", "2dr SUV": "SUV", "Convertible SUV": "SUV",
         "Wagon": "wagon", "4dr Hatchback": "hatchback", "2dr Hatchback": "hatchback", "Crew Cab Pickup": "pickup", "Extended Cab Pickup": "pickup",
         "Regular Cab Pickup": "pickup", "Passenger Minivan": "mini-van", "Cargo Minivan": "mini-van", "Passenger Van": "van", "Cargo Van": "van"}
def drive(s):
    s = str(s).lower()
    return "rwd" if "rear" in s else "fwd" if "front" in s else "4wd" if ("all" in s or "four" in s) else None
def trans(s):
    s = str(s).upper()
    return "manual" if s == "MANUAL" else "automatic" if s in ("AUTOMATIC", "AUTOMATED_MANUAL", "DIRECT_DRIVE") else None
def fuel(s):
    s = str(s).lower()
    return "electric" if "electric" in s else "diesel" if "diesel" in s else "gas"
def mode(s):
    s = s.dropna()
    return s.mode().iloc[0] if len(s) else None

ours = set(meta["manufacturers"])
added_makes, added_models = [], []
for (mk, md), g in d.groupby(["Make", "Model"]):
    k = key(mk)
    have = {fam(f["label"]) for f in veh.get(k, [])}
    if fam(md) in have:
        continue
    if k in ours and g.MSRP.min() < 60000:
        continue  # ordinary models of makes we have listings for: leave the menus to our data
    cyl = mode(g["Engine Cylinders"])
    defaults = {
        "type": STYLE.get(mode(g["Vehicle Style"])), "drive": drive(mode(g["Driven_Wheels"])), "fuel": fuel(mode(g["Engine Fuel Type"])),
        "transmission": trans(mode(g["Transmission Type"])), "cylinders": None if cyl in (None, 0) else float(cyl),
    }
    lo, hi = int(g.Year.min()), int(g.Year.max())
    # The MSRP data prices a few years of each model (it has the 458 Italia for 2013-2015 only), so the
    # menus allow a few years either side, and treat models priced in 2014+ as still sold. The estimate
    # uses the closest priced year and says so.
    entry = {"label": md, "years": [max(1990, lo - 4), hi + 2 if hi < 2014 else 2021], "price_years": [lo, hi], "count": 0, "trims": {}, "np": True,
             "defaults": {a: b for a, b in defaults.items() if b is not None}}
    if k not in veh:
        added_makes.append(k)
    veh.setdefault(k, []).append(entry)
    added_models.append(f"{k} {md}")
for k in veh:
    veh[k] = sorted(veh[k], key=lambda f: f["label"].lower())
json.dump(veh, open(OUT / "vehicles.json", "w"), separators=(",", ":"))
print("new makes", sorted(set(added_makes)))
print("new-price-only models", len(added_models))
print([m for m in added_models if m.split()[0] in ours][:80])
