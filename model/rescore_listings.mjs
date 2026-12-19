// Re-scores the listings whose miles per year is over 50,000.
//
// model/train.py capped miles per year at 50,000 when it scored the 4,810 listings, but the training
// data leaves it blank above that (all 307 such rows), and the browser now does the same. This script
// first rebuilds every other listing's estimate and deal grade (where capping and leaving it blank
// agree) and stops unless it reproduces the stored ones, then re-scores the 6 listings over 50,000 a
// year with the value left blank and updates their estimate, deal ratio and deal grade. Running it
// again changes nothing.
//
// Run: node model/rescore_listings.mjs            (check only)
//      node model/rescore_listings.mjs --write    (also rewrite public/data/listings.json)
import fs from "node:fs";
import { prepareModel, predict } from "../src/engine/gbm.js";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { NewPrice } from "../src/engine/msrp.js";
import { Estimator } from "../src/engine/estimator.js";
import { dealTier } from "../src/engine/features.js";

const D = new URL("../public/data/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, D)));
const part = (f) => {
  const b = fs.readFileSync(new URL(f, D));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const bin = async (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = read("model.json");
const ri = read("retention.json");
const rawMain = { ...idx, trees: decodeTrees(await bin(idx.bin)) };
const rawRet = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const meta = read("meta.json");
const msrp = read("msrp.json");
const main = prepareModel(rawMain);
const ret = prepareModel(rawRet);
const est = new Estimator(rawMain, meta, rawRet, msrp);
const np = new NewPrice(msrp);
const listings = read("listings.json");

const CAT = ["manufacturer", "model", "condition", "fuel", "title_status", "transmission", "drive", "type", "paint_color", "state"];

// the row train.py built for a listing (unknowns stay "unknown"; nothing is filled from typical specs)
const over50k = (l) => l.odometer != null && l.odometer / Math.max(2021 - l.year, 1) > 50000;
function rowOf(l, cap = false) {
  const age = Math.max(2021 - l.year, 0);
  const mpy = l.odometer == null ? NaN : l.odometer / Math.max(age, 1);
  const hit = np.lookup(l.manufacturer, l.model, l.year);
  const r = {
    age,
    odometer: l.odometer ?? NaN,
    miles_per_year: cap ? Math.min(mpy, 50000) : mpy > 50000 ? NaN : mpy,
    cylinders: l.cylinders ?? NaN,
    log_msrp: hit ? Math.log(hit.price) : NaN,
    msrp_gap: hit ? hit.gap : NaN,
    model1: `${l.manufacturer}|${l.model.split(" ")[0]}`,
    model2: `${l.manufacturer}|${l.model.split(" ").slice(0, 2).join(" ")}`,
  };
  for (const c of CAT) r[c] = l[c] ?? "unknown";
  return r;
}
function score(r) {
  const m = predict(main, r);
  if (Number.isNaN(r.log_msrp)) return m;
  const w = est.blendWeight(r);
  return w * (predict(ret, r) + r.log_msrp) + (1 - w) * m;
}

// 1) reproduce train.py on every listing the change doesn't touch
// (to $1, or 0.01% on pricier cars: the model parity tests allow 0.0001 in log price, about $4 on $40,000)
let off = 0;
let maxDiff = 0;
const worst = [];
const rest = listings.filter((l) => !over50k(l));
for (const l of rest) {
  const e = Math.round(Math.expm1(score(rowOf(l, true))));
  maxDiff = Math.max(maxDiff, Math.abs(e - l.estimate));
  if (Math.abs(e - l.estimate) > Math.max(1, l.estimate * 1e-4)) {
    off++;
    worst.push([l.id, l.year, l.model, l.estimate, e]);
  }
}
console.log(`reproduced ${rest.length - off} of ${rest.length} stored estimates (largest difference $${maxDiff})`);
if (off) {
  console.log(worst.slice(0, 10));
  process.exit(1);
}

// grade the way train.py did: the spread of the band the rounded estimate falls in, within its segment
function tierOf(price, e, r) {
  const seg = r.age > 15 ? 2 : Number.isNaN(r.log_msrp) ? 1 : 0;
  const qv = meta.spread.bands[seg * 5 + meta.band_edges.filter((x) => Math.log1p(e) > x).length];
  return dealTier(price, e, qv).tier;
}
const tierOff = listings.filter((l) => tierOf(l.price, l.estimate, rowOf(l)) !== l.deal_tier);
console.log(`reproduced ${listings.length - tierOff.length} of ${listings.length} stored deal grades from the stored estimates`);
if (tierOff.length) {
  console.log(tierOff.slice(0, 10).map((l) => [l.id, l.deal_tier, tierOf(l.price, l.estimate, rowOf(l))]));
  process.exit(1);
}

// 2) re-score the listings over 50,000 miles a year with the value left blank
const changed = [];
for (const l of listings.filter(over50k)) {
  const r = rowOf(l);
  const e = Math.round(Math.expm1(score(r)));
  const tier = tierOf(l.price, e, r);
  changed.push({ id: l.id, car: `${l.year} ${l.manufacturer} ${l.model}`, odometer: l.odometer, price: l.price, before: [l.estimate, l.deal_tier], after: [e, tier] });
  Object.assign(l, { estimate: e, deal_ratio: Math.round((l.price / e) * 1000) / 1000, deal_tier: tier });
}
console.table(changed.map((c) => ({ ...c, before: c.before.join(" "), after: c.after.join(" ") })));
const screened = changed.filter((c) => c.price / c.after[0] < 0.45);
if (screened.length) console.log("now under 45% of the estimate (train.py would have dropped these):", screened.map((c) => c.id));

// rewrite only these listings' three fields in the file's own text, so the rest stays byte-identical
// (train.py wrote it with Python's json, which keeps floats like 36656.0)
if (process.argv.includes("--write")) {
  let text = fs.readFileSync(new URL("listings.json", D), "utf8");
  for (const c of changed) {
    const l = listings.find((x) => x.id === c.id);
    const start = text.indexOf(`{"id":${c.id},`);
    const end = text.indexOf(`{"id":`, start + 1);
    const seg = text
      .slice(start, end < 0 ? undefined : end)
      .replace(/"estimate":[0-9.]+/, `"estimate":${l.estimate}.0`)
      .replace(/"deal_tier":"[A-Z]"/, `"deal_tier":"${l.deal_tier}"`)
      .replace(/"deal_ratio":[0-9.]+/, `"deal_ratio":${l.deal_ratio}`);
    text = text.slice(0, start) + seg + (end < 0 ? "" : text.slice(end));
  }
  JSON.parse(text);
  fs.writeFileSync(new URL("listings.json", D), text);
  console.log(`rewrote ${changed.length} listings in public/data/listings.json`);
}
