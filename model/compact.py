import json, gzip
def r(x, d=6):
    return float(f"{x:.{d}g}")
def compact(model, num_iteration=None):
    d = model.dump_model(num_iteration=num_iteration)
    trees = []
    for t in d["tree_info"]:
        nodes = []  # flat: internal nodes then leaves referenced by negative index
        leaves = []
        def walk(n):
            if "leaf_index" in n or "leaf_value" in n and "split_index" not in n:
                leaves.append([r(n["leaf_value"], 5), n.get("leaf_count", 0)])
                return -len(leaves)  # -1 -> leaf 0
            i = len(nodes); nodes.append(None)
            L = walk(n["left_child"]); Rr = walk(n["right_child"])
            if n["decision_type"] == "==":
                thr = [int(c) for c in str(n["threshold"]).split("||")]
            else:
                thr = r(n["threshold"], 7)
            mt = {"None": 0, "Zero": 1, "NaN": 2}[n["missing_type"]]
            nodes[i] = [n["split_feature"], thr, L, Rr, (1 if n["default_left"] else 0) + 2 * mt]
            return i
        root = walk(t["tree_structure"])
        trees.append({"n": nodes, "l": leaves})
    return {"trees": trees, "feature_names": d["feature_names"], "pandas_categorical": d.get("pandas_categorical")}
def size(obj):
    s = json.dumps(obj, separators=(",", ":"))
    return len(s) / 1e6, len(gzip.compress(s.encode())) / 1e6
