"""Write test/fixtures/msrp_cases.json: new-price matches from model/msrp_join.py that the JS port must reproduce.

    python model/fixtures.py path/to/used_cars_clean_clean.csv path/to/msrp.csv
(check_rows.json, the model-parity fixture, is written by train.py.)
"""
import sys, json
from pathlib import Path
import pandas as pd
from msrp_join import Lookup, load_msrp
lk = Lookup(load_msrp(sys.argv[2]))
df = pd.read_csv(sys.argv[1], low_memory=False, usecols=["manufacturer", "model", "year"]).dropna()
u = df.drop_duplicates(["manufacturer", "model"]).sample(1500, random_state=1)
extra = [("lamborghini", "huracan", 2016), ("ferrari", "458 italia", 2013), ("mclaren", "570s", 2017), ("rolls-royce", "ghost", 2012), ("acura", "nsx", 2017),
         ("bmw", "328i xdrive", 2013), ("mercedes-benz", "ml350", 2009), ("ram", "1500 laramie", 2015), ("mazda", "mazda3 i touring", 2016),
         ("rover", "range rover sport hse", 2014), ("chevrolet", "silverado 1500 lt", 2018)]
out = []
for a, b, y in [(a, b, float(y)) for a, b, y in u.itertuples(index=False)] + [(a, b, float(y)) for a, b, y in extra]:
    k = lk.match(a, b)
    p = lk.price(k, y) if k else (None, None)
    out.append({"make": a, "model": b, "year": y, "key": list(k) if k else None,
                "price": None if p[0] is None else int(p[0]), "gap": None if p[1] is None else int(p[1])})
path = Path(__file__).resolve().parents[1] / "test" / "fixtures" / "msrp_cases.json"
json.dump(out, open(path, "w"))
print(len(out), "cases,", sum(o["key"] is not None for o in out), "matched")
