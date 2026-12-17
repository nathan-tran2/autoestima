"""Add exotic and performance models to photo ID (public/data/clip_labels.json).

    python model/add_photo_labels.py

New labels are appended after the existing ones, so the shipped text embeddings
(public/data/clip_text.bin) only need the new rows; see model/build_text_bin.py.
Each label points at a Year/Make/Model menu entry (vehicles.json) so a match fills in the form.
"""
import json
from pathlib import Path
OUT = Path(__file__).resolve().parents[1] / "public" / "data"
EXTRA = [  # make key, menu label, name for the prompt, body type
    ("lamborghini", "Aventador", "Lamborghini Aventador", "coupe"), ("lamborghini", "Huracan", "Lamborghini Huracan", "coupe"),
    ("lamborghini", "Gallardo", "Lamborghini Gallardo", "coupe"), ("lamborghini", "Murcielago", "Lamborghini Murcielago", "coupe"),
    ("lamborghini", "Diablo", "Lamborghini Diablo", "coupe"),
    ("ferrari", "458 Italia", "Ferrari 458 Italia", "coupe"), ("ferrari", "F430", "Ferrari F430", "coupe"), ("ferrari", "360", "Ferrari 360 Modena", "coupe"),
    ("ferrari", "California", "Ferrari California", "convertible"), ("ferrari", "F12 Berlinetta", "Ferrari F12 Berlinetta", "coupe"),
    ("ferrari", "FF", "Ferrari FF", "coupe"), ("ferrari", "599", "Ferrari 599 GTB Fiorano", "coupe"), ("ferrari", "612 Scaglietti", "Ferrari 612 Scaglietti", "coupe"),
    ("ferrari", "575M", "Ferrari 575M Maranello", "coupe"), ("ferrari", "Enzo", "Ferrari Enzo", "coupe"),
    ("mclaren", "570S", "McLaren 570S", "coupe"), ("mclaren", "650S Coupe", "McLaren 650S", "coupe"), ("mclaren", "MP4-12C", "McLaren MP4-12C", "coupe"),
    ("bentley", "Continental GT", "Bentley Continental GT", "coupe"), ("bentley", "Continental Flying Spur", "Bentley Flying Spur", "sedan"),
    ("bentley", "Mulsanne", "Bentley Mulsanne", "sedan"), ("bentley", "Arnage", "Bentley Arnage", "sedan"),
    ("rolls-royce", "Ghost", "Rolls-Royce Ghost", "sedan"), ("rolls-royce", "Phantom", "Rolls-Royce Phantom", "sedan"),
    ("rolls-royce", "Wraith", "Rolls-Royce Wraith", "coupe"), ("rolls-royce", "Dawn", "Rolls-Royce Dawn", "convertible"),
    ("aston-martin", "DB9", "Aston Martin DB9", "coupe"), ("aston-martin", "V8 Vantage", "Aston Martin V8 Vantage", "coupe"),
    ("aston-martin", "Vanquish", "Aston Martin Vanquish", "coupe"), ("aston-martin", "Rapide", "Aston Martin Rapide", "sedan"),
    ("aston-martin", "DBS", "Aston Martin DBS", "coupe"), ("aston-martin", "DB7", "Aston Martin DB7", "coupe"),
    ("maserati", "Ghibli", "Maserati Ghibli", "sedan"), ("maserati", "Quattroporte", "Maserati Quattroporte", "sedan"),
    ("maserati", "GranTurismo", "Maserati GranTurismo", "coupe"), ("maserati", "Levante", "Maserati Levante", "SUV"),
    ("lotus", "Elise", "Lotus Elise", "convertible"), ("lotus", "Evora", "Lotus Evora", "coupe"), ("lotus", "Exige", "Lotus Exige", "coupe"),
    ("bugatti", "Veyron 16.4", "Bugatti Veyron", "coupe"),
    ("acura", "NSX", "Acura NSX", "coupe"), ("audi", "R8", "Audi R8", "coupe"), ("nissan", "GT-R", "Nissan GT-R", "coupe"),
    ("dodge", "Viper", "Dodge Viper", "coupe"), ("mercedes-benz", "AMG GT", "Mercedes-AMG GT", "coupe"),
    ("mercedes-benz", "SLS AMG", "Mercedes-Benz SLS AMG gullwing", "coupe"), ("lexus", "LFA", "Lexus LFA", "coupe"), ("ford", "GT", "Ford GT supercar", "coupe"),
    ("porsche", "Cayman", "Porsche Cayman", "coupe"), ("porsche", "Carrera GT", "Porsche Carrera GT", "convertible"), ("tesla", "Model X", "Tesla Model X", "SUV"),
]
L = json.load(open(OUT / "clip_labels.json"))
veh = json.load(open(OUT / "vehicles.json"))
key = lambda s: str(s).lower().replace("-", " ").strip()
have = {(l["manufacturer"], key(l["family"])) for l in L["labels"]}
added, missing = [], []
for mk, menu, name, typ in EXTRA:
    fam = next((f for f in veh.get(mk, []) if key(f["label"]) == key(menu)), None)
    if not fam:
        missing.append(f"{mk} {menu}"); continue
    if (mk, key(menu)) in have: continue
    L["labels"].append({"manufacturer": mk, "family": key(menu), "model": fam["label"], "label": name, "type": typ})
    added.append(name)
json.dump(L, open(OUT / "clip_labels.json", "w"), separators=(",", ":"))
print("added", len(added), "total", len(L["labels"]), "missing menu entries:", missing)
