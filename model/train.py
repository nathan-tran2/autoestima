"""Train the price model the site runs (LightGBM, Huber loss on log price) and export it.

    python model/train.py path/to/used_cars_clean_clean.csv path/to/listings_seed.csv path/to/old_app_model_meta.json

The CSV is the team's cleaned Craigslist data (data/used_cars_clean_clean.csv in the CSC 422 repo).
Split: same as the old CatBoost app model (90/10 test, then 10% of the rest for validation, seed 42),
so the 5,000 catalog listings (listings_seed.csv) are all held-out test rows.
Writes public/data/model*.json, meta.json and listings.json.
"""
import sys
import json, gzip, math, re, numpy as np, pandas as pd, lightgbm as lgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
CAT=["manufacturer","model","condition","fuel","title_status","transmission","drive","type","paint_color","state"]
NUM=["age","odometer","miles_per_year","cylinders"]
def load(p):
    df=pd.read_csv(p, low_memory=False).drop_duplicates().dropna(subset=["price","age"])
    df=df[df.price>0].copy(); df["log_price"]=np.log1p(df.price)
    for c in CAT: df[c]=df[c].fillna("unknown").astype(str)
    for c in NUM: df[c]=pd.to_numeric(df[c],errors="coerce")
    df["model1"]=df["manufacturer"]+"|"+df["model"].str.split().str[0].fillna("")
    df["model2"]=df["manufacturer"]+"|"+df["model"].str.split().str[:2].str.join(" ").fillna("")
    return df
def met(y,p):
    Y,P=np.expm1(y),np.expm1(p)
    return dict(mae=mean_absolute_error(Y,P), rmse=mean_squared_error(Y,P)**.5, r2=r2_score(Y,P), mape_med=np.median(np.abs(P-Y)/Y)*100, r2log=r2_score(y,p))
from pathlib import Path
from sklearn.model_selection import train_test_split
from compact import compact, size
OUT=Path(__file__).resolve().parents[1]/"public"/"data"
DATA,SEED_CSV,OLD_META=sys.argv[1],sys.argv[2],sys.argv[3]; OUT.mkdir(parents=True,exist_ok=True)
FEATS=CAT+NUM
P=dict(objective="huber",alpha=0.3,num_leaves=511,learning_rate=0.10,min_data_in_leaf=30,feature_fraction=0.8,bagging_fraction=0.8,bagging_freq=1,
       cat_smooth=10,cat_l2=10,max_cat_to_onehot=4,lambda_l2=1.0,verbose=-1,num_threads=2,seed=42)
df=load(DATA)
X=df[FEATS].copy()
for c in CAT: X[c]=X[c].astype("category")
y=df.log_price
Xa,Xte,ya,yte=train_test_split(X,y,test_size=0.10,random_state=42)
Xtr,Xv,ytr,yv=train_test_split(Xa,ya,test_size=0.10,random_state=42)
m=lgb.train(P,lgb.Dataset(Xtr,ytr,categorical_feature=CAT),8000,valid_sets=[lgb.Dataset(Xv,yv,categorical_feature=CAT)],callbacks=[lgb.early_stopping(200,verbose=False)])
bi=m.best_iteration
pv,pt,ptr=m.predict(Xv,num_iteration=bi),m.predict(Xte,num_iteration=bi),m.predict(Xtr,num_iteration=bi)
metrics=[dict(set="train",rows=len(ytr),**met(ytr,ptr)),dict(set="val",rows=len(yv),**met(yv,pv)),dict(set="test",rows=len(yte),**met(yte,pt))]
metrics=[{k:(float(v) if not isinstance(v,str) else v) for k,v in r.items()} for r in metrics]
print(pd.DataFrame(metrics).round(4).to_string())

# Price range: 10th-90th percentile of validation errors, per predicted-price band (errors are
# wider for cheap cars), so 80% of real prices land in the range.
edges=list(np.quantile(pv,[0.2,0.4,0.6,0.8]))
def band_of(p): return int(np.searchsorted(edges,p))
res=yv.values-pv; bins=np.array([band_of(p) for p in pv])
bands=[{"q10":float(np.quantile(res[bins==b],0.10)),"q90":float(np.quantile(res[bins==b],0.90))} for b in range(5)]
tb=np.array([band_of(p) for p in pt]); tr_=yte.values-pt
cover=np.mean([(bands[b]["q10"]<=r<=bands[b]["q90"]) for b,r in zip(tb,tr_)])
print("bands",bands,"test coverage",round(cover,3))

# Compare: old CatBoost app model metrics (from its metadata)
old=json.load(open(OLD_META))
imp=m.feature_importance("gain",iteration=bi); imp=imp/imp.sum()*100
importance=dict(sorted(zip(FEATS,map(float,imp)),key=lambda kv:-kv[1]))

m.save_model(str(OUT.parents[1]/"model"/"booster.txt"),num_iteration=bi)
model=compact(m,bi); model["categories"]={c:list(X[c].cat.categories) for c in CAT}
model["features"]=FEATS
s=json.dumps(model,separators=(",",":"))
# split the trees into 4 files (each under GitHub's web-upload size), plus a small index
trees=model.pop("trees"); k=math.ceil(len(trees)/4)
for i in range(4): (OUT/f"model-{i}.json").write_text(json.dumps({"trees":trees[i*k:(i+1)*k]},separators=(",",":")))
model["parts"]=4; (OUT/"model.json").write_text(json.dumps(model,separators=(",",":")))
print("model MB",round(len(s)/1e6,2),"gz",round(len(gzip.compress(s.encode()))/1e6,2), "trees",len(trees))

# Test rows for JS-vs-Python check
chk=df.loc[Xte.index[:500],FEATS].copy(); chk["pred"]=pt[:500]
chk.replace({np.nan:None}).to_json(OUT.parents[1]/"model"/"check_rows.json",orient="records")

# Meta for the browser
models_by_make={mk:{k:int(v) for k,v in g["model"].value_counts().items()} for mk,g in df.groupby("manufacturer")}
def mode_known(s):
    s=s[(s!="unknown")&s.notna()]; return s.mode().iloc[0] if len(s) else None
defaults={}
for key,g in [(f"{a}|{b}",g) for (a,b),g in df.groupby(["manufacturer","model"])]+[(a,g) for a,g in df.groupby("manufacturer")]:
    if "|" in key and len(g)<2: continue
    d={c:mode_known(g[c]) for c in ["type","drive","fuel","transmission"]}
    cyl=g["cylinders"].median(); d["cylinders"]=None if pd.isna(cyl) else float(cyl)
    mpy=g["miles_per_year"].median(); d["mpy"]=None if pd.isna(mpy) else round(float(mpy))
    d={k:v for k,v in d.items() if v is not None}
    defaults[key]=d
meta=dict(version="2.0 (LightGBM)",reference_year=2021,features=FEATS,categorical=CAT,numeric=NUM,
          manufacturers=sorted(df.manufacturer.unique().tolist()),models_by_make=models_by_make,defaults=defaults,
          vocab={c:sorted(df[c].unique().tolist()) for c in CAT if c not in("manufacturer","model")},
          trained_rows=int(len(Xtr)),metrics=metrics,error_bands=bands,band_edges=[float(e) for e in edges],
          feature_importance=importance,best_iteration=int(bi),params={k:P[k] for k in("objective","alpha","num_leaves","learning_rate","min_data_in_leaf")},
          previous={"name":"CatBoost (v1)","metrics":old["metrics"]},
          base_value=float(np.mean(ptr)))
(OUT/"meta.json").write_text(json.dumps(meta,separators=(",",":")))
print("meta.json KB",round(len(json.dumps(meta))/1e3))

# Catalog: the 5,000 held-out listings the old app used (all from this test split), re-scored
seed=pd.read_csv(SEED_CSV)
S=seed.copy(); S["age"]=(2021-S["year"]).clip(lower=0)
S["miles_per_year"]=(S["odometer"]/S["age"].clip(lower=1)).clip(upper=50000)
for c in CAT: S[c]=S[c].fillna("unknown").astype(str)
XS=S[FEATS].copy()
for c in CAT: XS[c]=pd.Categorical(XS[c],categories=X[c].cat.categories)
S["estimate"]=np.round(np.expm1(m.predict(XS,num_iteration=bi)))
TIERS=[(0.80,"S"),(0.90,"A"),(0.97,"B"),(1.05,"C"),(1.15,"D"),(math.inf,"F")]
S["deal_ratio"]=(S["price"]/S["estimate"]).round(3)
S["deal_tier"]=[next(t for lim,t in TIERS if r<=lim) for r in S["deal_ratio"]]
keep=["manufacturer","model","condition","fuel","title_status","transmission","drive","type","paint_color","state","year","odometer","cylinders","price","estimate","deal_tier","deal_ratio"]
S=S[keep]; S.insert(0,"id",range(1,len(S)+1))
S.replace({np.nan:None}).to_json(OUT/"listings.json",orient="records")
print("listings", len(S), "KB", round((OUT/"listings.json").stat().st_size/1e3), S.deal_tier.value_counts().to_dict())
