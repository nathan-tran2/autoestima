"""Model-year photos for the Value, Compare and Sell pages: photos.json "years" and safer "families".
The listing cards already carry a photo near their own model year (clean_photos.py). Pages that price a
car you type in only had one photo per model family, so a 2015 Charger showed a 1969 Charger. This adds,
per family, the best Commons photo for each model year we have candidates for (same name checks as
clean_photos.ok, within 2 model years), and swaps a family photo that's far from the years the family
was actually listed in for one from those years.
    python model/year_photos.py path/to/CSC422-project/app/backend"""
import json, sys, re, urllib.parse
from pathlib import Path
from clean_photos import ok, YEARS, BACKEND  # BACKEND comes from argv

OUT = Path(__file__).resolve().parents[1] / "public" / "data" / "photos.json"
THUMB = "https://thumb.wikimedia.org/wikipedia/commons/thumb/"
UP = "https://upload.wikimedia.org/wikipedia/commons/"

def pack(url):
    """Short form: thumb path without its repeated file name ("a/ab/X.jpg"), or "u:" + original path."""
    if url.startswith(THUMB):
        rest = url[len(THUMB):]
        head, _, tail = rest.rpartition("/")
        if tail == "960px-" + head.rsplit("/", 1)[-1]: return head
        return "t:" + rest
    if url.startswith(UP): return "u:" + url[len(UP):]
    return "x:" + url

def unpack(s):  # mirrors src/lib/photos.js
    if s.startswith("u:"): return UP + s[2:]
    if s.startswith("t:"): return THUMB + s[2:]
    if s.startswith("x:"): return s[2:]
    return f"{THUMB}{s}/960px-{s.rsplit('/', 1)[-1]}"

def name_years(url):
    return [int(y) for y in YEARS.findall(urllib.parse.unquote(url.rsplit("/", 1)[-1]))]

if __name__ == "__main__":
    cands = json.load(open(f"{BACKEND}/data/photo_candidates.json"))
    fy = json.load(open(f"{BACKEND}/data/family_years.json"))
    P = json.load(open(OUT))
    years = {}
    for key, cs in cands.items():
        fam, y = key.rsplit("|", 1); y = int(y)
        good = [c for c in cs if c[4] >= 2.0 and ok(c[0], y)]
        if good: years.setdefault(fam, {})[str(y)] = pack(good[0][0])
    for fam, m in years.items():
        assert all(unpack(v) in {c[0] for k, cs in cands.items() if k.startswith(fam + "|") for c in cs} for v in m.values()), fam
    # families: the years each was listed in (Craigslist data), to judge the family photo
    span = {}
    for mk, models in fy.items():
        for mdl, info in models.items():
            fam = P["models"].get(f"{mk}|{mdl}")
            if fam and info.get("years"):
                lo, hi = info["years"]; a, b = span.get(fam, (lo, hi)); span[fam] = (min(a, lo), max(b, hi))
    swapped = []
    for fam, url in list(P["families"].items()):
        if fam not in span: continue
        lo, hi = span[fam]
        ys = name_years(url)
        far = ys and min(min(abs(y - lo), abs(y - hi)) if not (lo <= y <= hi) else 0 for y in ys) > 3
        if not far and ok(url, min(max(ys[0], lo), hi) if ys else hi): continue
        target = hi - (hi - lo) // 3  # listings lean recent
        m = years.get(fam, {})
        near = sorted(m, key=lambda k: abs(int(k) - target))
        if near and abs(int(near[0]) - target) <= 6:
            P["families"][fam] = unpack(m[near[0]]); swapped.append((fam, url.rsplit("/", 1)[-1][:60], near[0]))
    P["years"] = years
    # families that only have model-year photos (Ram 1500 after Ram split from Dodge): let the menu name find them
    make_key = {}
    for k, fam in P["models"].items(): make_key.setdefault(fam.split("|")[0], k.split("|")[0])
    mapped = set(P["models"].values())
    added = 0
    for fam in years:
        mk, label = fam.split("|", 1)
        k = f"{make_key.get(mk, mk.lower())}|{label.lower()}"
        if fam not in mapped and k not in P["models"]:
            P["models"][k] = fam; added += 1
    # the Value/Sell menus' own names ("rover" + "Range Rover Sport") -> "Land Rover|Range Rover Sport"
    make_name = {v: k for k, v in make_key.items()}
    menu = json.load(open(OUT.parent / "vehicles.json"))
    for mk, fams in menu.items():
        for f in fams:
            k, fam = f"{mk}|{f['label'].lower()}", f"{make_name.get(mk, '')}|{f['label']}"
            if k not in P["models"] and (fam in P["families"] or fam in years):
                P["models"][k] = fam; added += 1
    # the model year in each family photo's file name, so the site can skip it for cars far from it
    P["family_year"] = {f: round(sum(ys) / len(ys)) for f, u in P["families"].items() if (ys := name_years(u))}
    json.dump(P, open(OUT, "w"), separators=(",", ":"))
    print(f"year photos for {len(years)} families, {sum(len(v) for v in years.values())} model years; swapped {len(swapped)} family photos; {added} menu names added")
    for s in swapped: print("  ", s)
