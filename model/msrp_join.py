"""Attach a new-car price (base MSRP, Car Features and MSRP dataset, 2001-2017 rows) to each listing."""
import re, numpy as np, pandas as pd
def norm(s): return re.sub(r"[^a-z0-9]+"," ",str(s).lower()).strip()
MAKE={"mercedes-benz":"mercedes benz","land rover":"land rover","rover":"land rover","alfa-romeo":"alfa romeo","aston-martin":"aston martin"}
def load_msrp(path):
    d=pd.read_csv(path); d=d[d.Year>=2001]
    d["mk"]=d.Make.map(norm); d["md"]=d.Model.map(norm)
    # base price for that model-year = lowest trim (what "new from" means), plus the median for reference
    g=d.groupby(["mk","md","Year"]).MSRP.agg(["min","median"]).reset_index()
    return g
def rewrite(mk,m):
    """Candidate spellings of a Craigslist model name in the MSRP dataset's naming."""
    out=[m]
    if mk=="bmw":
        out.append(re.sub(r"^(\d)(\d\d)\w*","\\1 series",m))
    if mk=="mercedes benz":
        x=re.match(r"^(ml|gl[a-z]?|cl[a-z]?|sl[a-z]?|[a-z]{1,3})\s?(\d{2,3})",m)
        if x: p=x.group(1); out.append(("m" if p=="ml" else p)+" class")
    if mk=="chevrolet" and m.startswith("silverado") and not re.search(r"[23]500",m): out.append("silverado 1500")
    if mk=="gmc" and m.startswith("sierra") and not re.search(r"[23]500",m): out.append("sierra 1500")
    if mk=="dodge" and m.startswith("1500"): return ["ram pickup 1500"]
    if mk=="mazda":
        out.append(re.sub(r"^mazda\s?(\d)",r"\1",m)); 
        if "miata" in m or m.startswith("mx 5"): out.append("mx 5 miata")
    out.append(re.sub(r"^([a-z]+)(\d)",r"\1 \2",m))
    return out
class Lookup:
    def __init__(self,g):
        self.by={}
        for (mk,md),x in g.groupby(["mk","md"]): self.by.setdefault(mk,{})[md]=dict(zip(x.Year,x["min"]))
        self.toks={mk:sorted(((md.split(),md) for md in v),key=lambda t:-len(t[0])) for mk,v in self.by.items()}
    def match(self,make,model):
        mk=MAKE.get(make,norm(make)); m0=norm(model)
        if mk=="ram": mk="dodge"
        for m in rewrite(mk,m0):
            r=self._match(mk,m)
            if r: return r
        return None
    def _match(self,mk,m):
        if mk=="land rover" and not m.startswith("range rover") and m.split()[:1]==["range"]: m="range rover "+m[6:]
        if mk=="land rover" and m.split()[:1] in (["sport"],["evoque"],["velar"]): m="range rover "+m
        if mk not in self.toks: return None
        t=m.split()
        for mt,md in self.toks[mk]:
            if t[:len(mt)]==mt: return mk,md
        # compact forms: "f150" vs "f 150", "model s"
        j="".join(t)
        for mt,md in self.toks[mk]:
            if j.startswith("".join(mt)) and len("".join(mt))>=2: return mk,md
        return None
    def price(self,key,year):
        ys=self.by[key[0]][key[1]]
        if year is None or np.isnan(year): return np.nan,np.nan
        y=min(ys,key=lambda k:(abs(k-year),-k))
        return ys[y], abs(y-year)
def attach(df,lk):
    cache={}; out_p=[]; out_g=[]
    for mk,md,yr in zip(df.manufacturer,df.model,df.year):
        k=(mk,md)
        if k not in cache: cache[k]=lk.match(mk,md)
        key=cache[k]
        if key is None: out_p.append(np.nan); out_g.append(np.nan); continue
        p,g=lk.price(key,yr); out_p.append(p); out_g.append(g)
    df["log_msrp"]=np.log(np.array(out_p,dtype=float)); df["msrp_gap"]=np.array(out_g,dtype=float)
    return df
if __name__=="__main__":
    import sys
    lk=Lookup(load_msrp("/home/claude/ext/msrp/cars.csv"))
    df=pd.read_csv("/home/claude/orig/data/used_cars_clean_clean.csv",low_memory=False)
    df=attach(df,lk)
    print("matched",df.log_msrp.notna().mean())
    print(df.groupby("manufacturer").log_msrp.apply(lambda s:s.notna().mean()).sort_values().to_string())
    un=df[df.log_msrp.isna()].groupby(["manufacturer","model"]).size().sort_values(ascending=False)
    print(un.head(60).to_string())
