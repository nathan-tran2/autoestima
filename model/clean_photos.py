"""Second pass on listing photos (after export_extras.py): stricter Wikimedia file-name checks.
Skips event/classic shots that a year in the name lets through ("Ford_Mustang_ADAC_Klassik_2018" for
a 2018 Mustang), concept and show-only cars, and photos more than 5 model years off (a 2024 Trax for
a 2017). A listing that loses its photo gets another candidate for its family and year, then the
family photo, and otherwise the drawn illustration.
    python model/clean_photos.py path/to/CSC422-project/app/backend"""
import json, re, sys, os, urllib.parse
from pathlib import Path
BACKEND = sys.argv[1]
sys.path.insert(0, BACKEND); os.environ["PHOTO_FETCH"] = "0"
from app import photos as ph

OUT = Path(__file__).resolve().parents[1] / "public" / "data"
PART = set("interior engine dashboard dash cockpit badge emblem logo headlight headlights taillight taillights tailights wheel wheels rim rims seat seats steering gauge gauges console trunk boot grille charging detail details closeup hood mirror ambulance ambulances police sheriff lapd csi taxi firetruck maintenance lighting crash wreck wrecked damage abandoned burned cutaway diecast lego toy scale controls cabin armrest diff scoop radio mural wrapped submarine fedex rv".split())
EVENT = set("bonhams auction concours oldtimer oldtimertreffen vintage classic classics klassik klassiker youngtimer treffen historic historique veteran antique museum retro concept prototype limousine hotrod lowrider drag racing racecar nascar rallye rallymobil wrc dtm stcc autox art classique".split())
# photos rejected by eye (model/photo_reject.txt): close-ups, interiors, race/police/art cars, cars too small to see
_rej = [l.strip() for l in open(Path(__file__).with_name("photo_reject.txt")) if l.strip() and not l.startswith("#")]
REJECT = {l for l in _rej if not l.startswith("series: ")}
SERIES = tuple(l[len("series: "):] for l in _rej if l.startswith("series: "))  # every file whose name starts with one of these
YEARS = re.compile(r"(?<!\d)(19[5-9]\d|20[0-2]\d)(?!\d)")

def ok(url, year):
    if not url: return False
    raw = urllib.parse.unquote(url.split("/thumb/", 1)[1].split("/")[2] if "/thumb/" in url else url.rsplit("/", 1)[-1])
    if raw in REJECT or raw.startswith(SERIES): return False
    name = urllib.parse.unquote(url.rsplit("/", 1)[-1]).lower()
    toks = set(re.split(r"[^a-z0-9]+", name))
    if toks & PART: return False
    if year and int(year) >= 1990 and toks & EVENT: return False
    ys = [int(y) for y in YEARS.findall(name)]
    if year and ys and min(abs(y - int(year)) for y in ys) > 5: return False
    return True

if __name__ == "__main__":
    fam = json.load(open(f"{BACKEND}/data/photo_cache.json"))
    cands = json.load(open(f"{BACKEND}/data/photo_candidates.json"))
    colors = json.load(open(f"{BACKEND}/data/photo_colors.json"))
    L = json.load(open(OUT / "listings.json"))
    changed = lost = 0
    for r in L:
        if ok(r.get("photo"), r.get("year")): continue
        k, y = r.get("family"), r.get("year")
        url = None
        c = [u for u in cands.get(f"{k}|{int(y)}", []) if ok(u[0] if isinstance(u, (list, tuple)) else u, y)] if k and y else []
        if c:
            url = ph.pick_listing_photo(c, int(y), r.get("paint_color"), colors)
            if not ok(url, y): url = None
        exact = bool(url)
        if not url and ok(fam.get(k), y): url = fam.get(k)
        changed += 1; lost += url is None
        r["photo"], r["photo_exact"] = url, exact
    # the photo's own paint (from the color classifier's cache), so a caption never claims the ad's color for it
    for r in L:
        probs = colors.get(r.get("photo") or "", {})
        top = max(probs.items(), key=lambda kv: kv[1]) if probs else None
        r["photo_color"] = top[0] if top and top[1] >= 0.6 else None
    json.dump(L, open(OUT / "listings.json", "w"), separators=(",", ":"))
    print(f"re-picked {changed} listing photos, {lost} now use the illustration; with a photo {sum(1 for r in L if r.get('photo'))} of {len(L)}")
