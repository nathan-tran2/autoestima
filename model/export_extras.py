"""Add photos, body styles, menus and photo-ID labels to the exported data (run after train.py).

    python model/export_extras.py path/to/CSC422-project/app/backend

Reuses the old Autoestima backend's photo caches and name helpers from the team repo
(app/backend/data/photo_*.json, family_years.json, family_trims.json; app/vision.py, app/photos.py).
"""
import json, sys, re, math, numpy as np, pandas as pd
BACKEND = sys.argv[1]
sys.path.insert(0, BACKEND)
import os; os.environ["PHOTO_FETCH"]="0"
from app.vision import model_family, pretty_model, make_name, build_labels, CAR_TEMPLATES, TYPE_PROMPTS, COLORS
from app import photos as ph
from pathlib import Path
OUT=Path(__file__).resolve().parents[1]/"public"/"data"
meta=json.load(open(OUT/"meta.json"))
L=json.load(open(OUT/"listings.json"))
fam_photo=json.load(open(f"{BACKEND}/data/photo_cache.json"))
cands=json.load(open(f"{BACKEND}/data/photo_candidates.json"))
colors=json.load(open(f"{BACKEND}/data/photo_colors.json"))
# Photo sanity checks (file names from Wikimedia Commons): skip close-ups of parts, emergency and
# work vehicles, auction/museum classics shown for modern cars, and photos whose year is far off.
import urllib.parse
PART=set("interior engine dashboard dash cockpit badge emblem logo headlight headlights taillight taillights wheel wheels rim rims seat seats steering gauge gauges console trunk boot grille charging detail details closeup hood mirror ambulance police taxi firetruck maintenance lighting crash wreck wrecked burned cutaway diecast lego toy scale".split())
CLASSIC=set("bonhams auction concours oldtimer vintage classic museum retro".split())
CORVETTE={1:(1953,1962),2:(1963,1967),3:(1968,1982),4:(1984,1996),5:(1997,2004),6:(2005,2013),7:(2014,2019),8:(2020,2030)}
def photo_ok(url, year):
    if not url: return False
    name=urllib.parse.unquote(url.rsplit("/",1)[-1]).lower()
    toks=set(re.split(r"[^a-z0-9]+",name))
    if toks & PART: return False
    if not year: return True
    year=int(year)
    if year>=1990 and toks & CLASSIC: return False
    g=re.search(r"corvette[^a-z0-9]*\(?c([1-8])(?![0-9a-z])",name)
    if g:
        lo,hi=CORVETTE[int(g.group(1))]
        if not lo-1<=year<=hi+1: return False
    ys=[int(y) for y in re.findall(r"(?<!\d)(19[5-9]\d|20[0-2]\d)(?!\d)",name)]
    if ys and min(abs(y-year) for y in ys)>8: return False
    return True

def fk(make, model):
    try: return ph.family_key(make, model)
    except Exception: return None
# family photo per known make|model, and per listing a year/color photo
model_fam={}
for mk,models in meta["models_by_make"].items():
    for mo,n in models.items():
        if mo in("other","unknown"): continue
        k=fk(mk,mo)
        if k and fam_photo.get(k): model_fam[f"{mk}|{mo}"]=k
fams={k:v for k,v in fam_photo.items() if v and photo_ok(v,None)}
hit_year=0
for r in L:
    k=fk(r["manufacturer"],r["model"]); r["family"]=k
    url=None
    if k and r.get("year"):
        c=cands.get(f"{k}|{int(r['year'])}")
        if c: c=[u for u in c if photo_ok(u[0] if isinstance(u,(list,tuple)) else u,r["year"])]
        if c:
            url=ph.pick_listing_photo(c,int(r["year"]),r.get("paint_color"),colors)
            if not photo_ok(url,r["year"]): url=None
    if url: hit_year+=1
    fam_url=fams.get(k) if k else None
    r["photo"]=url or (fam_url if photo_ok(fam_url,r.get("year")) else None)
    r["photo_exact"]=bool(url)
print("listings with year photo",hit_year,"with any photo",sum(1 for r in L if r["photo"]),"of",len(L))
# body type for cards/lineup (same rule as catalog.body_types)
PICKUP=re.compile(r"\b(f-?\d50|silverado|sierra|tacoma|tundra|frontier|ranger|colorado|canyon|titan|ridgeline|gladiator|dakota|s10|sonoma|[123]500|super duty|pickup)\b")
D=meta["defaults"]
def body(make,model,typ):
    if typ and typ not in("unknown","other",""): return typ
    model=str(model or "")
    for key in (f"{make}|{model}",f"{make}|{' '.join(model.split()[:2])}",f"{make}|{model.split(' ')[0]}"):
        t=(D.get(key) or {}).get("type")
        if t and t not in("unknown","other"): return t
    return "pickup" if PICKUP.search(model) else "sedan"
for r in L: r["body"]=body(r["manufacturer"],r["model"],r["type"])
json.dump(L,open(OUT/"listings.json","w"),separators=(",",":"))
json.dump({"families":fams,"models":model_fam},open(OUT/"photos.json","w"),separators=(",",":"))
# vehicles menus from our data (years each family/trim was listed)
fy=json.load(open(f"{BACKEND}/data/family_years.json"))
ft=json.load(open(f"{BACKEND}/data/family_trims.json"))
def norm(s): return re.sub(r"\s+"," ",s.lower().replace("-"," ")).strip()
veh={}
for mk,fams_ in fy.items():
    trims_by=ft.get(mk,{})
    tmap={norm(k):v for k,v in trims_by.items()}
    out=[]
    for key,v in fams_.items():
        if norm(v["label"]) in("unknown","other","all new","new") or v["label"].isdigit(): continue
        tr={t:x["years"] for t,x in sorted(tmap.get(norm(v["label"]),{}).items(),key=lambda kv:-kv[1]["count"]) if x["count"]>=3}
        out.append({"label":v["label"],"years":v["years"],"count":v["count"],"trims":tr})
    veh[mk]=sorted(out,key=lambda d:d["label"].lower())
json.dump(veh,open(OUT/"vehicles.json","w"),separators=(",",":"))
print("vehicles makes",len(veh),"families",sum(len(v) for v in veh.values()))
# CLIP labels for in-browser photo ID
mm={"models_by_make":meta["models_by_make"],"defaults":D}
labels=build_labels(mm,40)
json.dump({"labels":[{k:l[k] for k in("manufacturer","family","model","label","type")} for l in labels],
           "templates":CAR_TEMPLATES,"types":TYPE_PROMPTS,"colors":COLORS},open(OUT/"clip_labels.json","w"),separators=(",",":"))
print("clip labels",len(labels))
for f in OUT.iterdir(): print(f.name, round(f.stat().st_size/1e3),"KB")
