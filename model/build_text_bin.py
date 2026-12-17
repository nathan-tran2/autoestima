"""Insert text embeddings for newly added photo-ID labels into public/data/clip_text.bin.

    python model/build_text_bin.py new_rows.bin N_OLD

clip_text.bin rows: one per car label, then body styles, then colors (768 float32 each).
new_rows.bin holds the embeddings of labels N_OLD.. (in clip_labels.json order), computed in a
browser with the same SigLIP text model and prompt the site uses ("this is a photo of a {label}.",
lowercased) -- e.g. by running src/engine/clip.worker.js's text side, or window.autoestimaExportText().
"""
import sys, json, numpy as np
from pathlib import Path
OUT = Path(__file__).resolve().parents[1] / "public" / "data"
D = 768
L = json.load(open(OUT / "clip_labels.json"))
n_old = int(sys.argv[2])
old = np.fromfile(OUT / "clip_text.bin", dtype="<f4").reshape(-1, D)
new = np.fromfile(sys.argv[1], dtype="<f4").reshape(-1, D)
n_t, n_c = len(L["types"]), len(L["colors"])
assert len(old) == n_old + n_t + n_c, (len(old), n_old, n_t, n_c)
assert n_old + len(new) == len(L["labels"]), (n_old, len(new), len(L["labels"]))
out = np.vstack([old[:n_old], new, old[n_old:]]).astype("<f4")
out.tofile(OUT / "clip_text.bin")
print("rows", len(out), "=", len(L["labels"]), "cars +", n_t, "types +", n_c, "colors")
