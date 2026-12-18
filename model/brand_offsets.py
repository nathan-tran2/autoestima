"""Brand correction for cars priced from their new price alone (retention model).

    python model/brand_offsets.py path/to/used_cars_clean_clean.csv path/to/used_cars_expanded_clean.csv path/to/msrp.csv

Brands hold value differently, and the retention model learned mostly from mainstream brands, so it
undervalues exotics that hold value (Ferrari) and overvalues brands that drop fast (Maserati). For makes
we have real listings of but can't price from their own model (Ferrari and Aston Martin listings have no
model names; Maserati, Bentley, Saab... only appear in the expanded CSV), this measures the median log
error of the retention-only estimate and stores it, shrunk toward 0 for small samples, in meta.json.
Exotic makes with no listings at all (Lamborghini, McLaren, Bugatti) get the Ferrari/Aston Martin average.
The check is 2-fold within each make: offsets estimated on half the listings, tested on the other half.
"""
import sys, json, numpy as np, pandas as pd, lightgbm as lgb
from pathlib import Path
from msrp_join import Lookup, load_msrp, attach, norm
HERE = Path(__file__).resolve().parent; OUT = HERE.parent / "public" / "data"
CAT=["manufacturer","model","condition","fuel","title_status","transmission","drive","type","paint_color","state"]
NUM=["age","odometer","miles_per_year","cylinders"]
meta=json.load(open(OUT/"meta.json")); r=lgb.Booster(model_file=str(HERE/"retention.txt"))
cats=json.load(open(OUT/"retention.json"))["categories"]
g=load_msrp(sys.argv[3]); LK=Lookup(g)
SHRINK=10
def predict(u):
    X=u[CAT+NUM+["log_msrp","msrp_gap"]].copy()
    for c in CAT: X[c]=X[c].fillna("unknown").astype(str)
    X["model1"]=X.manufacturer+"|"+X.model.str.split().str[0].fillna("")  # model family, as in the browser
    X["model2"]=X.manufacturer+"|"+X.model.str.split().str[:2].str.join(" ").fillna("")
    X=X[r.feature_name()]
    for c in cats: X[c]=pd.Categorical(X[c],categories=cats[c])
    for c in NUM: X[c]=pd.to_numeric(X[c],errors="coerce")
    return r.predict(X)+u.log_msrp.values
# 1) makes in the training data whose listings have no model name: new price = that make's median base price in the nearest year
clean=pd.read_csv(sys.argv[1],low_memory=False)
rows=[]
for mk,name in [("ferrari","ferrari"),("aston-martin","aston martin")]:
    d=clean[clean.manufacturer==mk].drop_duplicates(["model","year","odometer","price"]).copy()
    by=g[g.mk==name].groupby("Year")["min"].median()
    d["log_msrp"]=[np.log(by.loc[min(by.index,key=lambda y:(abs(y-yr),-y))]) for yr in d.year]
    d["msrp_gap"]=[abs(min(by.index,key=lambda y:(abs(y-yr),-y))-yr) for yr in d.year]
    d["model"]="other"; d["make"]=mk
    rows.append(d)
# 2) makes that only appear in the expanded CSV (make in the model text)
ex=pd.read_csv(sys.argv[2],low_memory=False)
u=ex[ex.manufacturer=="unknown"].copy()
u["make"]=u.model.astype(str).str.split().str[0].replace({"rolls":"rolls-royce"})
u["model_name"]=u.model.astype(str).str.split().str[1:].str.join(" ")
u=u[~u.make.isin(meta["manufacturers"])&(u.model_name.str.len()>0)].drop_duplicates(["make","model_name","odometer","price"])
u["manufacturer"]=u.make; u["model"]=u.model_name; u=attach(u,LK); u=u[u.log_msrp.notna()]
u["manufacturer"]="__unseen__"; u["model"]="unknown"
rows.append(u)
D=pd.concat(rows,ignore_index=True); D=D[D.price>=500].copy()
D["res"]=np.log1p(D.price)-np.log1p(np.expm1(predict(D)))
def offsets(d):
    o={}
    for mk,x in d.groupby("make"):
        n=len(x); o[mk]=float(np.median(x.res)*n/(n+SHRINK))
    return o
# 2-fold check within each make
rng=np.random.default_rng(0); D["fold"]=rng.integers(0,2,len(D))
ape0,ape1,ins=[],[],[]
# coverage of the range the site shows: 10th-90th percentile for makes with 10+ listings (a measured
# correction), 5th-95th otherwise (see Estimator.band in src/engine/estimator.js)
b80,b90=meta["unseen_band_80"],meta["unseen_band"]
big=D.make.map(D.make.value_counts())>=10
for f in (0,1):
    o=offsets(D[D.fold!=f]); t=D[D.fold==f]
    adj=t.res-t.make.map(o).fillna(0)
    P0=np.expm1(np.log1p(t.price)-t.res); P1=np.expm1(np.log1p(t.price)-adj)
    ape0+=list(np.abs(P0-t.price)/t.price); ape1+=list(np.abs(P1-t.price)/t.price)
    bt=big[t.index]
    ins+=list(np.where(bt,(adj>=b80["q10"])&(adj<=b80["q90"]),(adj>=b90["q10"])&(adj<=b90["q90"])))
print("2-fold check: median error without %.1f%%, with brand offsets %.1f%%, in range %.1f%%"%(np.median(ape0)*100,np.median(ape1)*100,np.mean(ins)*100))
o=offsets(D)
cnt=D.make.value_counts().to_dict()
superc=[k for k in ("ferrari","aston-martin") if k in o]
sup=float(np.average([o[k] for k in superc],weights=[cnt[k] for k in superc]))
for mk in ("lamborghini","mclaren","bugatti"): o.setdefault(mk,sup)
print({k:(round(v,3),cnt.get(k,0)) for k,v in sorted(o.items(),key=lambda kv:-kv[1])})
meta["brand_offsets"]={"offsets":{k:round(v,4) for k,v in o.items()},"listings":{k:int(v) for k,v in cnt.items()},"shrink":SHRINK,
    "check":{"rows":int(len(D)),"mape_med_before":float(np.median(ape0)*100),"mape_med_after":float(np.median(ape1)*100),"in_range":float(np.mean(ins))},
    "supercar_from":superc}
(OUT/"meta.json").write_text(json.dumps(meta,separators=(",",":")))
