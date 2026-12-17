"""Pack the compact tree JSON (see compact.py) into a small binary file for the browser.

    python model/binary.py            # public/data/model-*.json + retention.json -> model.bin + retention.bin

Layout (little-endian), decoded by src/engine/binary.js into the same trees as the JSON:
  header   "AEGB", version u32, trees u32, nodes u32, leaves u32, cat_bytes u32
  float32  threshold[nodes]   (for categorical splits: unused, 0)
  float32  leaf_value[leaves], leaf_count[leaves]
  int16    left[nodes], right[nodes]           (child >= 0: node; < 0: leaf -child-1)
  uint16   nodes_per_tree[trees], leaves_per_tree[trees]
  uint8    feature[nodes], flags[nodes]        (bit 0 default-left, bits 1-2 missing type, bit 3 categorical)
  bytes    categories: per categorical node, varint(count) then varint gaps between sorted category indices
The file is gzipped (GitHub Pages doesn't compress binary files) and split into parts of at most 3 MB (model.0.bin, model.1.bin, ...); the browser joins them.
"""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np

OUT = Path(__file__).resolve().parents[1] / "public" / "data"


def varint(n, out):
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return


def pack(trees):
    nodes = [n for t in trees for n in t["n"]]
    leaves = [l for t in trees for l in t["l"]]
    thr = np.zeros(len(nodes), "<f4")
    left = np.zeros(len(nodes), "<i2"); right = np.zeros(len(nodes), "<i2")
    feat = np.zeros(len(nodes), "u1"); flags = np.zeros(len(nodes), "u1")
    cats = bytearray()
    for i, (f, t, l, r, fl) in enumerate(nodes):
        feat[i], left[i], right[i], flags[i] = f, l, r, fl
        if isinstance(t, list):
            flags[i] |= 8
            s = sorted(t)
            varint(len(s), cats)
            prev = 0
            for c in s:
                varint(c - prev, cats)
                prev = c
        else:
            thr[i] = np.float32(min(max(t, -3.4e38), 3.4e38)) if abs(t) < 1e38 else np.float32(np.inf if t > 0 else -np.inf)
    lv = np.array([l[0] for l in leaves], "<f4"); lc = np.array([l[1] for l in leaves], "<f4")
    npt = np.array([len(t["n"]) for t in trees], "<u2"); lpt = np.array([len(t["l"]) for t in trees], "<u2")
    head = b"AEGB" + struct.pack("<5I", 1, len(trees), len(nodes), len(leaves), len(cats))
    return b"".join([head, thr.tobytes(), lv.tobytes(), lc.tobytes(), left.tobytes(), right.tobytes(), npt.tobytes(), lpt.tobytes(), feat.tobytes(), flags.tobytes(), bytes(cats)])


PART = 3_000_000  # bytes per file, so each stays small enough for GitHub's web uploader


def write(trees, name):
    """Write name.0.bin, name.1.bin, ... and return (list of file names, total bytes)."""
    data = gzip.compress(pack(trees), 9, mtime=0)
    stem = name[:-4] if name.endswith(".bin") else name
    for old in OUT.glob(f"{stem}*.bin"):
        old.unlink()
    files = []
    for i in range(0, len(data), PART):
        files.append(f"{stem}.{len(files)}.bin")
        (OUT / files[-1]).write_bytes(data[i:i + PART])
    return files, len(data)


if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "--split":
    # re-split existing single-file exports into parts and point the JSON indexes at them
    for idx_name, stem in [("model.json", "model"), ("retention.json", "retention")]:
        data = (OUT / f"{stem}.bin").read_bytes()
        (OUT / f"{stem}.bin").unlink()
        files = []
        for i in range(0, len(data), PART):
            files.append(f"{stem}.{len(files)}.bin")
            (OUT / files[-1]).write_bytes(data[i:i + PART])
        idx = json.load(open(OUT / idx_name)); idx["bin"] = files
        (OUT / idx_name).write_text(json.dumps(idx, separators=(",", ":")))
        print(idx_name, files)
elif __name__ == "__main__":
    # one-off conversion of older JSON exports; train.py now writes the .bin files directly
    idx = json.load(open(OUT / "model.json"))
    if "parts" in idx:
        main = [t for i in range(idx["parts"]) for t in json.load(open(OUT / f"model-{i}.json"))["trees"]]
        print(write(main, "model.bin"))
    ret = json.load(open(OUT / "retention.json"))
    if "trees" in ret:
        print(write(ret["trees"], "retention.bin"))
