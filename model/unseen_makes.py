"""Test the "never seen this make" path on real listings of makes the model wasn't trained on.

    python model/unseen_makes.py path/to/used_cars_expanded_clean.csv path/to/msrp.csv

The team's expanded CSV keeps ~5,600 rows whose make was missing, with the make in the model text
("maserati ghibli", "bentley continental gt"). None of these makes are in the training data, so
they are a fair test of how the site prices a car from its new price alone (retention model, make
and model unknown, exactly what the browser does). Writes the summary into public/data/meta.json.
"""
import sys, json, numpy as np, pandas as pd, lightgbm as lgb
from pathlib import Path
from msrp_join import Lookup, load_msrp, attach
HERE = Path(__file__).resolve().parent; OUT = HERE.parent / "public" / "data"
CAT=["manufacturer","model","condition","fuel","title_status","transmission","drive","type","paint_color","state"]
NUM=["age","odometer","miles_per_year","cylinders"]
meta=json.load(open(OUT/"meta.json")); r=lgb.Booster(model_file=str(HERE/"retention.txt"))
cats=json.load(open(OUT/"retention.json"))["categories"]
df=pd.read_csv(sys.argv[1],low_memory=False)
u=df[df.manufacturer=="unknown"].copy()
u["make"]=u.model.astype(str).str.split().str[0]
u["model_name"]=u.model.astype(str).str.split().str[1:].str.join(" ")
u=u[~u.make.isin(meta["manufacturers"]) & (u.model_name.str.len()>0)]
u=u.drop_duplicates(["make","model_name","odometer","price"])  # reposted ads
u["manufacturer"]=u.make; u["model"]=u.model_name
u=attach(u,Lookup(load_msrp(sys.argv[2])))
u=u[u.log_msrp.notna() & (u.price>=500)].copy()
X=u[CAT+NUM+["log_msrp","msrp_gap"]].copy()
X["manufacturer"]="__unseen__"; X["model"]="unknown"
for c in CAT: X[c]=X[c].fillna("unknown").astype(str)
X["model1"]=X["model2"]="__unseen__|unknown"  # an unseen make has no known model family
X=X[r.feature_name()]
for c in cats: X[c]=pd.Categorical(X[c],categories=cats[c])
for c in NUM: X[c]=pd.to_numeric(X[c],errors="coerce")
u["pred"]=np.expm1(r.predict(X)+u.log_msrp.values)
u["ape"]=np.abs(u.pred-u.price)/u.price
band=meta["unseen_band"]; lr=np.log1p(u.price)-np.log1p(u.pred)
u["in_range"]=(lr>=band["q10"])&(lr<=band["q90"])
by=u.groupby("make").agg(rows=("price","size"),median_price=("price","median"),mape_med=("ape",lambda s:float(np.median(s)*100)),in_range=("in_range","mean")).sort_values("rows",ascending=False)
print(by.round(3).to_string())
summary=dict(rows=int(len(u)),makes=int(u.make.nunique()),mape_med=float(np.median(u.ape)*100),mae=float(np.mean(np.abs(u.pred-u.price))),in_range=float(u.in_range.mean()),
             by_make={k:dict(rows=int(v.rows),median_price=float(v.median_price),mape_med=round(float(v.mape_med),1)) for k,v in by.iterrows() if v.rows>=10})
x=u[u.make.isin(["maserati","bentley","mclaren"])]
summary["luxury"]=dict(rows=int(len(x)),mape_med=float(np.median(x.ape)*100),in_range=float(x.in_range.mean()))
print(json.dumps(summary,indent=1))
print(u[u.make.isin(["bentley","mclaren"])][["make","model_name","year","odometer","price","pred"]].round(0).to_string())
meta["unseen_makes_test"]=summary
(OUT/"meta.json").write_text(json.dumps(meta,separators=(",",":")))
