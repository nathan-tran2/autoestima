// Runs the exported LightGBM model in the browser.
// model.json: { features, categories: {feature: [values]}, trees: [{ n: nodes, l: leaves }] }
// node = [featureIndex, threshold | categoryIndexList, left, right, flags]; a child < 0 is leaf (-child - 1).
// flags: bit 0 = missing values go left; bits 1-2 = missing type (0 none, 1 zero, 2 NaN).

export function prepareModel(raw) {
  const catIndex = {};
  for (const [f, vals] of Object.entries(raw.categories)) catIndex[f] = new Map(vals.map((v, i) => [v, i]));
  const isCat = raw.features.map((f) => f in raw.categories);
  const trees = raw.trees.map((t) => {
    const nodes = t.n.map(([f, thr, l, r, flags]) => ({
      f,
      thr: Array.isArray(thr) ? null : thr,
      set: Array.isArray(thr) ? new Set(thr) : null,
      l,
      r,
      defLeft: (flags & 1) === 1,
      mt: flags >> 1,
    }));
    const leafVal = Float64Array.from(t.l.map((x) => x[0]));
    const leafCount = Float64Array.from(t.l.map((x) => x[1]));
    // cover of each internal node (training rows reaching it), for TreeSHAP
    const cover = new Float64Array(nodes.length);
    const coverOf = (c) => (c < 0 ? leafCount[-c - 1] : cover[c]);
    for (let i = nodes.length - 1; i >= 0; i--) cover[i] = coverOf(nodes[i].l) + coverOf(nodes[i].r);
    return { nodes, leafVal, leafCount, cover, coverOf };
  });
  return { features: raw.features, catIndex, isCat, trees };
}

// One input row (object keyed by feature name) -> numeric vector (category index or NaN).
export function encode(model, row) {
  return model.features.map((f, i) => {
    const v = row[f];
    if (model.isCat[i]) {
      const idx = model.catIndex[f].get(v == null ? "unknown" : String(v));
      return idx === undefined ? NaN : idx;
    }
    return v == null || v === "" ? NaN : Number(v);
  });
}

function goLeft(node, x) {
  let v = x[node.f];
  if (node.set) return !Number.isNaN(v) && node.set.has(v); // unseen or missing categories go right
  if (Number.isNaN(v)) {
    if (node.mt === 2) return node.defLeft;
    v = 0; // missing type none/zero: NaN counts as zero
  }
  if (node.mt === 1 && v === 0) return node.defLeft;
  return v <= node.thr;
}

export function predictVec(model, x) {
  let s = 0;
  for (const t of model.trees) {
    let c = 0;
    if (t.nodes.length === 0) {
      s += t.leafVal[0];
      continue;
    }
    while (c >= 0) c = goLeft(t.nodes[c], x) ? t.nodes[c].l : t.nodes[c].r;
    s += t.leafVal[-c - 1];
  }
  return s;
}

export const predict = (model, row) => predictVec(model, encode(model, row));

// ---- TreeSHAP (Lundberg et al., path-dependent algorithm) -----------------------------
// Returns one SHAP value per feature (log-price units); they sum to prediction - expected value.
export function shap(model, row) {
  const x = encode(model, row);
  const phi = new Float64Array(model.features.length);
  for (const t of model.trees) {
    if (t.nodes.length === 0) continue;
    treeShap(t, x, phi);
  }
  return Array.from(phi);
}

export function expectedValue(model) {
  let s = 0;
  for (const t of model.trees) {
    if (t.nodes.length === 0) {
      s += t.leafVal[0];
      continue;
    }
    let tot = 0, w = 0;
    for (let i = 0; i < t.leafVal.length; i++) {
      tot += t.leafVal[i] * t.leafCount[i];
      w += t.leafCount[i];
    }
    s += tot / w;
  }
  return s;
}

function treeShap(t, x, phi) {
  // path elements: feature index d, zero fraction z, one fraction o, weight w
  const recurse = (node, path, pz, po, pi) => {
    path = extend(path, pz, po, pi);
    if (node < 0) {
      const v = t.leafVal[-node - 1];
      for (let i = 1; i < path.length; i++) {
        const w = unwoundSum(path, i);
        phi[path[i].d] += w * (path[i].o - path[i].z) * v;
      }
      return;
    }
    const n = t.nodes[node];
    const hot = goLeft(n, x) ? n.l : n.r;
    const cold = hot === n.l ? n.r : n.l;
    const rc = t.coverOf(node);
    let iz = 1, io = 1;
    let k = -1;
    for (let i = 1; i < path.length; i++) if (path[i].d === n.f) { k = i; break; }
    if (k >= 0) {
      iz = path[k].z;
      io = path[k].o;
      path = unwind(path, k);
    }
    recurse(hot, path, (iz * t.coverOf(hot)) / rc, io, n.f);
    recurse(cold, path, (iz * t.coverOf(cold)) / rc, 0, n.f);
  };
  recurse(0, [], 1, 1, -1);
}

function extend(path, pz, po, pi) {
  const m = path.map((p) => ({ ...p }));
  const l = m.length;
  m.push({ d: pi, z: pz, o: po, w: l === 0 ? 1 : 0 });
  for (let i = l - 1; i >= 0; i--) {
    m[i + 1].w += (po * m[i].w * (i + 1)) / (l + 1);
    m[i].w = (pz * m[i].w * (l - i)) / (l + 1);
  }
  return m;
}

function unwind(path, i) {
  const m = path.map((p) => ({ ...p }));
  const l = m.length - 1;
  let n = m[l].w;
  const o = m[i].o, z = m[i].z;
  for (let j = l - 1; j >= 0; j--) {
    if (o !== 0) {
      const tmp = m[j].w;
      m[j].w = (n * (l + 1)) / ((j + 1) * o);
      n = tmp - (m[j].w * z * (l - j)) / (l + 1);
    } else {
      m[j].w = (m[j].w * (l + 1)) / (z * (l - j));
    }
  }
  for (let j = i; j < l; j++) {
    m[j].d = m[j + 1].d;
    m[j].z = m[j + 1].z;
    m[j].o = m[j + 1].o;
  }
  m.pop();
  return m;
}

function unwoundSum(path, i) {
  const l = path.length - 1;
  const o = path[i].o, z = path[i].z;
  let total = 0;
  let n = path[l].w;
  if (o !== 0) {
    for (let j = l - 1; j >= 0; j--) {
      const tmp = (n * (l + 1)) / ((j + 1) * o);
      total += tmp;
      n = path[j].w - (tmp * z * (l - j)) / (l + 1);
    }
  } else {
    for (let j = l - 1; j >= 0; j--) total += (path[j].w * (l + 1)) / (z * (l - j));
  }
  return total;
}
