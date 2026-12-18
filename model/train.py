"""Train the price models the site runs (LightGBM, Huber loss on log price) and export them.

    python model/train.py path/to/used_cars_clean_clean.csv path/to/listings_seed.csv path/to/old_app_model_meta.json path/to/msrp.csv

msrp.csv is the "Car Features and MSRP" dataset (Cooper Union on Kaggle, 11,914 trims, 1990-2017;
the 1990-2000 prices are placeholders, so only 2001-2017 is used). Each listing gets the base price
of its model when new (nearest year), which feeds two models:
  * main: log price from the listing details + log new price (+ how many years off that price is)
  * retention: log(price / new price) from the same features, i.e. how much of its new price a car keeps.
    It works in ratios, so it carries over to exotics with few or no listings (Lamborghini, McLaren...).
Known cars use a blend of both; cars outside our listings use the retention model alone.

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
    y,p=np.asarray(y),np.asarray(p)
    Y,P=np.expm1(y),np.expm1(p)
    return dict(mae=mean_absolute_error(Y,P), rmse=mean_squared_error(Y,P)**.5, r2=r2_score(Y,P), mape_med=np.median(np.abs(P-Y)/Y)*100, r2log=r2_score(y,p))
from pathlib import Path
from sklearn.model_selection import train_test_split
from compact import compact, size
from msrp_join import Lookup, load_msrp, attach
from binary import write as write_bin
OUT=Path(__file__).resolve().parents[1]/"public"/"data"
DATA,SEED_CSV,OLD_META,MSRP=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4]; OUT.mkdir(parents=True,exist_ok=True)
# model1/model2: the model's family (first one or two words), so rare trims borrow from common ones
FAM=["model1","model2"]; CATS=CAT+FAM
FEATS=CAT+NUM+["log_msrp","msrp_gap"]+FAM
P=dict(objective="huber",alpha=0.2,num_leaves=511,learning_rate=0.07,min_data_in_leaf=15,feature_fraction=0.8,bagging_fraction=0.8,bagging_freq=1,
       cat_smooth=10,cat_l2=10,max_cat_to_onehot=4,lambda_l2=1.0,verbose=-1,num_threads=2,seed=42)
df=load(DATA)
LK=Lookup(load_msrp(MSRP)); df=attach(df,LK)
print("rows with a new price",round(df.log_msrp.notna().mean(),3))
X=df[FEATS].copy()
for c in CATS: X[c]=X[c].astype("category")
y=df.log_price
Xa,Xte,ya,yte=train_test_split(X,y,test_size=0.10,random_state=42)
Xtr,Xv,ytr,yv=train_test_split(Xa,ya,test_size=0.10,random_state=42)
# Craigslist relists the same car. Rows with the same make, model, year and exact mileage (over 100
# miles) count as one car, and training rows that share a car with a validation or test row are
# dropped, so every score below is on cars the model never saw in any listing.
ok=df.odometer>100
GID=pd.Series(np.where(ok,df.groupby(["manufacturer","model","year","odometer"]).ngroup(),-1-np.arange(len(df))),index=df.index)
held=set(GID.loc[Xv.index])|set(GID.loc[Xte.index])
keep_tr=~GID.loc[Xtr.index].isin(held).values
RELISTED=int((~keep_tr).sum()); print("training rows dropped as relistings of held-out cars",RELISTED)
Xtr,ytr=Xtr[keep_tr],ytr[keep_tr]
# validation picks trees, the blend weight and the error bands, so it shouldn't hold reposts of test cars either
keep_v=~GID.loc[Xv.index].isin(set(GID.loc[Xte.index])).values
RELISTED_V=int((~keep_v).sum()); print("validation rows dropped as relistings of test cars",RELISTED_V)
Xv,yv=Xv[keep_v],yv[keep_v]
# Not every Craigslist price is a price: some ads list a monthly payment or a deposit ($741 for a 2020
# Silverado). A quick screening model (out-of-fold for training rows) flags prices under 45% of what
# similar cars ask, or under $1,000 for a car it puts at $3,000+, and those rows leave every split.
# Test scores are on the remaining test cars; the old all-rows test score is kept for comparison.
SP=dict(P,num_leaves=255,learning_rate=0.1)
def screen_fit(Xs,ys): return lgb.train(SP,lgb.Dataset(Xs,ys,categorical_feature=CATS),300)
oof=pd.Series(np.nan,index=Xtr.index)
folds=np.arange(len(Xtr))%3; np.random.default_rng(42).shuffle(folds)
for k in range(3):
    fm=screen_fit(Xtr[folds!=k],ytr[folds!=k]); oof.iloc[np.where(folds==k)[0]]=fm.predict(Xtr[folds==k])
sm=screen_fit(Xtr,ytr)
def junk(Xs,ys,pred):
    price,est=np.expm1(ys.values),np.expm1(pred)
    return (price<0.45*est)|((price<1000)&(est>=3000))
jtr=junk(Xtr,ytr,oof.values); jv=junk(Xv,yv,sm.predict(Xv)); jte=junk(Xte,yte,sm.predict(Xte))
JUNK=dict(train=int(jtr.sum()),val=int(jv.sum()),test=int(jte.sum()))
print("payment/deposit-style prices dropped",JUNK)
Xte_all,yte_all=Xte,yte
Xtr,ytr=Xtr[~jtr],ytr[~jtr]; Xv,yv=Xv[~jv],yv[~jv]; Xte,yte=Xte[~jte],yte[~jte]
TR=df.loc[Xtr.index]  # counts, defaults and menus come from training rows only
m=lgb.train(P,lgb.Dataset(Xtr,ytr,categorical_feature=CATS),8000,valid_sets=[lgb.Dataset(Xv,yv,categorical_feature=CATS)],callbacks=[lgb.early_stopping(200,verbose=False)])
bi=m.best_iteration
# Retention model: log(price / new price), trained on the listings that have a new price.
LM=df.log_msrp
R=dict(P,num_leaves=127)
# no model-family features here: this model also prices cars of makes we never saw, and it does
# that better without them (median error 19.9% vs 23.7% with make and model hidden)
FR=CAT+NUM+["log_msrp","msrp_gap"]
mtr,mv=LM.loc[Xtr.index].notna().values,LM.loc[Xv.index].notna().values
r=lgb.train(R,lgb.Dataset(Xtr[mtr][FR],(ytr-LM.loc[Xtr.index])[mtr],categorical_feature=CAT),8000,
            valid_sets=[lgb.Dataset(Xv[mv][FR],(yv-LM.loc[Xv.index])[mv],categorical_feature=CAT)],callbacks=[lgb.early_stopping(200,verbose=False)])
ri=r.best_iteration
def rp(Xs): return r.predict(Xs[FR],num_iteration=ri)
# Blend weight: retention share starts at W and grows for models with few listings,
# w = W + (1-W) * K / (n + K), n = listings of that make+model in the data (meta.models_by_make).
NCOUNT=TR.groupby(["manufacturer","model"]).size()
K=37.0
def weights(Xs,W):
    n=np.array([NCOUNT.get((a,b),0) for a,b in zip(Xs.manufacturer.astype(str),Xs.model.astype(str))],dtype=float)
    return W+(1-W)*K/(n+K)
def blend_pred(Xs,W):
    pm=m.predict(Xs,num_iteration=bi); lm=LM.loc[Xs.index].values
    pr=rp(Xs)+lm; w=weights(Xs,W)
    return np.where(np.isnan(lm),pm,w*pr+(1-w)*pm)
# base weight picked on validation
W=min(np.arange(0,1.01,0.1),key=lambda w:np.mean(np.abs(np.expm1(blend_pred(Xv,w))-np.expm1(yv))))
W=float(round(W,1)); print("blend weight",W,"K",K,"retention trees",ri)
pv,pt,ptr=blend_pred(Xv,W),blend_pred(Xte,W),blend_pred(Xtr,W)
metrics=[dict(set="train",rows=len(ytr),**met(ytr,ptr)),dict(set="val",rows=len(yv),**met(yv,pv)),dict(set="test",rows=len(yte),**met(yte,pt)),
         dict(set="test_all",rows=len(yte_all),**met(yte_all,blend_pred(Xte_all,W)))]
metrics=[{k:(float(v) if not isinstance(v,str) else v) for k,v in r_.items()} for r_ in metrics]
print(pd.DataFrame(metrics).round(4).to_string())
# Expensive cars and "never seen" cars (make and model hidden, i.e. what an exotic gets)
lmte=LM.loc[Xte.index].values; NEW=np.exp(np.nan_to_num(lmte))
def sub(p,mask): 
    Y=np.expm1(yte.values[mask]); Q=np.expm1(p[mask]); e=np.abs(Q-Y)
    return dict(rows=int(mask.sum()),mae=float(e.mean()),mape_med=float(np.median(e/Y)*100))
def hide(Xs):
    Xh=Xs.copy()
    for c in ["manufacturer","model"]: Xh[c]=pd.Categorical(["unknown"]*len(Xh),categories=X[c].cat.categories)
    for c in FAM: Xh[c]=pd.Categorical([None]*len(Xh),categories=X[c].cat.categories)  # unseen family, as in the browser
    return Xh
p_old=None
hid=rp(hide(Xte))+lmte
special={
 "new_80k":dict(label="Cars that cost $80k+ new",model=sub(pt,NEW>=80000),hidden=sub(hid,NEW>=80000)),
 "new_50k":dict(label="Cars that cost $50k+ new",model=sub(pt,NEW>=50000),hidden=sub(hid,NEW>=50000)),
 "matched":dict(label="All cars with a known new price",model=sub(pt,NEW>1),hidden=sub(hid,NEW>1)),
}
print(json.dumps(special,indent=0))

# Price range: 10th-90th percentile of validation errors, per predicted-price band (errors are
# wider for cheap cars), so 80% of real prices land in the range.
# Errors also differ by kind of car: cars over 15 years old and cars without a known new price miss
# more. So bands are per segment (0: newer with a new price, 1: newer without, 2: over 15 years) and
# predicted-price fifth: 15 cells, each from about 1,000 validation cars or more.
edges=list(np.quantile(pv,[0.2,0.4,0.6,0.8]))
def seg_of(age,lm): return 2 if age>15 else (1 if np.isnan(lm) else 0)
def band_of(p,seg=0): return seg*5+int(np.searchsorted(edges,p))
segv=np.array([seg_of(a_,l_) for a_,l_ in zip(Xv.age.values,LM.loc[Xv.index].values)])
res=yv.values-pv; bins=np.array([band_of(p,g) for p,g in zip(pv,segv)])
print("validation rows per band",np.bincount(bins,minlength=15).tolist())
bands=[{"q10":float(np.quantile(res[bins==b],0.10)),"q90":float(np.quantile(res[bins==b],0.90))} for b in range(15)]
# Where an asking price sits among real prices of similar cars: quantiles of log(price / estimate)
# per band, for the deal labels (percentile of the asking price, see src/engine/features.js)
QS=[0.05,0.10,0.25,0.50,0.75,0.90,0.95]
spread={"qs":QS,"bands":[[float(np.quantile(res[bins==b],q)) for q in QS] for b in range(15)]}
segte=np.array([seg_of(a_,l_) for a_,l_ in zip(Xte.age.values,LM.loc[Xte.index].values)])
tb=np.array([band_of(p,g) for p,g in zip(pt,segte)]); tr_=yte.values-pt
cover=np.mean([(bands[b]["q10"]<=r_<=bands[b]["q90"]) for b,r_ in zip(tb,tr_)])
print("bands",bands,"test coverage",round(cover,3))
# Wider range for cars we have no listings of: validation errors of the retention model with
# make and model hidden, on cars that cost $50k+ new.
lmv=LM.loc[Xv.index].values; mk=(~np.isnan(lmv))&(np.exp(np.nan_to_num(lmv))>=50000)
hres=(yv.values-(rp(hide(Xv))+lmv))[mk]
# 5th-95th percentile: brand effects make real never-seen makes miss more often than this
# held-out check suggests (see model/unseen_makes.py), so the range is wider than the usual 80%.
unseen_band={"q10":float(np.quantile(hres,0.05)),"q90":float(np.quantile(hres,0.95)),"rows":int(mk.sum()),"pct":[5,95]}
# makes with a measured brand correction (model/brand_offsets.py) get the usual 10th-90th percentile range
unseen_band_80={"q10":float(np.quantile(hres,0.10)),"q90":float(np.quantile(hres,0.90)),"rows":int(mk.sum()),"pct":[10,90]}
hte=yte.values-hid; mt=NEW>=50000
unseen_band["test_coverage"]=float(np.mean((hte[mt]>=unseen_band["q10"])&(hte[mt]<=unseen_band["q90"])))  # cars of seen makes; see unseen_makes.py for never-seen makes
print("unseen band",unseen_band)
spread["unseen"]=[float(np.quantile(hres,q)) for q in QS]
# Does the 80% range hold for every kind of car? Test-set coverage by group.
nte=np.array([NCOUNT.get((a,b),0) for a,b in zip(Xte.manufacturer.astype(str),Xte.model.astype(str))])
inr=np.array([(bands[b]["q10"]<=r_<=bands[b]["q90"]) for b,r_ in zip(tb,tr_)])
agete=Xte.age.values; pte=np.expm1(pt)
groups=[("Estimate","under $5k",pte<5000),("Estimate","$5k-15k",(pte>=5000)&(pte<15000)),("Estimate","$15k-30k",(pte>=15000)&(pte<30000)),("Estimate","$30k+",pte>=30000),
        ("Age","0-3 years",agete<=3),("Age","4-8 years",(agete>3)&(agete<=8)),("Age","9-15 years",(agete>8)&(agete<=15)),("Age","16+ years",agete>15),
        ("Listings of the model","200+",nte>=200),("Listings of the model","30-199",(nte>=30)&(nte<200)),("Listings of the model","under 30",nte<30),
        ("Price when new","known",~np.isnan(lmte)),("Price when new","unknown",np.isnan(lmte)),
        ("Title","clean",Xte.title_status.astype(str).values=="clean"),("Title","not clean",Xte.title_status.astype(str).values!="clean")]
calibration=[dict(group=g,label=l,rows=int(mk_.sum()),coverage=float(inr[mk_].mean())) for g,l,mk_ in groups if mk_.sum()>=30]
print(pd.DataFrame(calibration).to_string())

# Compare: old CatBoost app model metrics (from its metadata)
old=json.load(open(OLD_META))
imp=m.feature_importance("gain",iteration=bi); imp=imp/imp.sum()*100
importance=dict(sorted(zip(FEATS,map(float,imp)),key=lambda kv:-kv[1]))

m.save_model(str(OUT.parents[1]/"model"/"booster.txt"),num_iteration=bi)
model=compact(m,bi); model["categories"]={c:list(X[c].cat.categories) for c in CATS}
model["features"]=FEATS
# trees go to a compact binary file (model/binary.py); model.json keeps features and categories
trees=model.pop("trees")
model["bin"],nbytes=write_bin(trees,"model.bin"); (OUT/"model.json").write_text(json.dumps(model,separators=(",",":")))
rm=compact(r,ri); rtrees=rm.pop("trees"); rm["categories"]={c:model["categories"][c] for c in CAT}; rm["features"]=FR
rm["bin"],rbytes=write_bin(rtrees,"retention.bin"); (OUT/"retention.json").write_text(json.dumps(rm,separators=(",",":")))
print("retention bin MB",round(rbytes/1e6,2))
r.save_model(str(OUT.parents[1]/"model"/"retention.txt"),num_iteration=ri)
# new-price table for the browser (same lookup as msrp_join.py, ported to src/engine/msrp.js)
(OUT/"msrp.json").write_text(json.dumps({mk:{md:{str(int(y)):int(p) for y,p in ys.items()} for md,ys in v.items()} for mk,v in LK.by.items()},separators=(",",":")))
print("msrp.json KB",round((OUT/"msrp.json").stat().st_size/1e3))
print("model.bin MB",round(nbytes/1e6,2),"trees",len(trees))

# Test rows for JS-vs-Python check
chk=df.loc[Xte.index[:500],FEATS].copy(); chk["pred"]=pt[:500]
chk["blend_w"]=weights(Xte.iloc[:500],W); chk["pred_main"]=m.predict(Xte.iloc[:500],num_iteration=bi); chk["pred_ret"]=rp(Xte.iloc[:500])
chk.replace({np.nan:None}).to_json(OUT.parents[1]/"test"/"fixtures"/"check_rows.json",orient="records")

# Meta for the browser
models_by_make={mk:{k:int(v) for k,v in g["model"].value_counts().items()} for mk,g in TR.groupby("manufacturer")}
def mode_known(s):
    s=s[(s!="unknown")&s.notna()]; return s.mode().iloc[0] if len(s) else None
defaults={}
for key,g in [(f"{a}|{b}",g) for (a,b),g in TR.groupby(["manufacturer","model"])]+[(a,g) for a,g in TR.groupby("manufacturer")]:
    if "|" in key and len(g)<2: continue
    d={c:mode_known(g[c]) for c in ["type","drive","fuel","transmission"]}
    cyl=g["cylinders"].median(); d["cylinders"]=None if pd.isna(cyl) else float(cyl)
    mpy=g["miles_per_year"].median(); d["mpy"]=None if pd.isna(mpy) else round(float(mpy))
    d={k:v for k,v in d.items() if v is not None}
    defaults[key]=d
meta=dict(version="3.3 (LightGBM + new price + model family, relistings held out, payment-style prices dropped)",spread=spread,calibration=calibration,relisted_dropped=RELISTED,relisted_dropped_val=RELISTED_V,junk_dropped=JUNK,blend_weight=W,blend_k=K,unseen_band=unseen_band,unseen_band_80=unseen_band_80,special_metrics=special,
          retention_trees=int(ri),msrp_source="Car Features and MSRP (Cooper Union, Kaggle), 2001-2017 base prices",reference_year=2021,features=FEATS,categorical=CAT,numeric=NUM,
          manufacturers=sorted(TR.manufacturer.unique().tolist()),models_by_make=models_by_make,defaults=defaults,
          vocab={c:sorted(df[c].unique().tolist()) for c in CAT if c not in("manufacturer","model")},
          trained_rows=int(len(Xtr)),metrics=metrics,error_bands=bands,band_segments=3,band_edges=[float(e) for e in edges],
          feature_importance=importance,best_iteration=int(bi),params={k:P[k] for k in("objective","alpha","num_leaves","learning_rate","min_data_in_leaf")},
          previous={"name":"CatBoost (v1)","metrics":old["metrics"]},
          base_value=float(np.mean(ptr)),msrp_mean=float(LM.loc[Xtr.index].mean()))
(OUT/"meta.json").write_text(json.dumps(meta,separators=(",",":")))
print("meta.json KB",round(len(json.dumps(meta))/1e3))

# Catalog: the 5,000 held-out listings the old app used (all from this test split), re-scored
seed=pd.read_csv(SEED_CSV)
S=seed.copy(); S["age"]=(2021-S["year"]).clip(lower=0)
S=attach(S,LK)
S["miles_per_year"]=(S["odometer"]/S["age"].clip(lower=1)).clip(upper=50000)
for c in CAT: S[c]=S[c].fillna("unknown").astype(str)
S["model1"]=S["manufacturer"]+"|"+S["model"].str.split().str[0].fillna("")
S["model2"]=S["manufacturer"]+"|"+S["model"].str.split().str[:2].str.join(" ").fillna("")
XS=S[FEATS].copy()
for c in CATS: XS[c]=pd.Categorical(XS[c],categories=X[c].cat.categories)
wS=weights(XS,W)
S["estimate"]=np.round(np.expm1(np.where(S.log_msrp.isna(),m.predict(XS,num_iteration=bi),wS*(rp(XS)+S.log_msrp.values)+(1-wS)*m.predict(XS,num_iteration=bi))))
S["msrp"]=np.round(np.exp(S.log_msrp))
S["deal_ratio"]=(S["price"]/S["estimate"]).round(3)
# not real asking prices (monthly payments, deposits, placeholders): see model/clean_listings.py
S=S[~((S.deal_ratio<0.45)|((S.price<1000)&(S.estimate>=3000)))].copy()
# deal grade = percentile of the price among real prices of similar cars (same as dealTier in src/engine/features.js)
CUTS=[(0.05,"S"),(0.10,"A"),(0.25,"B"),(0.75,"C"),(0.90,"D"),(math.inf,"F")]
def grade(price,est,seg):
    qv=spread["bands"][band_of(math.log1p(est),seg)]
    pc=float(np.interp(math.log(price/est),qv,QS,left=0.0,right=1.0))
    return next(t for lim,t in CUTS if (pc<lim if lim<0.5 else pc<=lim))
S["deal_tier"]=[grade(p_,e_,seg_of(a_,l_)) for p_,e_,a_,l_ in zip(S["price"],S["estimate"],S["age"],S["log_msrp"])]
keep=["manufacturer","model","condition","fuel","title_status","transmission","drive","type","paint_color","state","year","odometer","cylinders","price","estimate","msrp","deal_tier","deal_ratio"]
S=S[keep]; S.insert(0,"id",range(1,len(S)+1))
S.replace({np.nan:None}).to_json(OUT/"listings.json",orient="records")
print("listings", len(S), "KB", round((OUT/"listings.json").stat().st_size/1e3), S.deal_tier.value_counts().to_dict())
