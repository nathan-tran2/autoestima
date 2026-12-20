// Present-day check: our estimates vs. Edmunds' average dealer list prices for used model years
// (Raleigh, NC pages, viewed Sept-Dec 2026; model/edmunds_raleigh.csv). Fits one factor per brand group
// and one per body type, reports the error on held-out models, and writes both into market.json.
//   node model/present_check.mjs
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, BRAND_GROUPS, SEGMENTS, groupOf, segmentOf } from "../src/engine/estimator.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => { const b = fs.readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), market = data("market.json");
const { groups, segments, present_check, make_factors, model_factors, ...baseMarket } = market; // estimates before any present-day factor
const est = new Estimator({ ...idx, trees: decodeTrees(await bin(idx.bin)) }, data("meta.json"), { ...ri, trees: decodeTrees(await bin(ri.bin)) }, data("msrp.json"), baseMarket);

const rows = fs.readFileSync(here + "edmunds_raleigh.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, list, miles, viewed] = l.split(",");
  const r = est.estimate({ manufacturer: make, model, year: +year, odometer: +miles, state: "nc", title_status: "clean" }, 0);
  return { make, model, year: +year, list: +list, miles: +miles, viewed, est: r.estimate, group: groupOf(make), seg: segmentOf(r.row.type), y: Math.log(+list / r.estimate) };
});
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify(rows)); // for side experiments
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
// Brand-group offsets, then body-type offsets on what's left, each shrunk toward no change (the
// index move alone) by K and KS pseudo-rows. On held-out models, K=2, KS=3 missed by 6.9%; no shrinking
// (0, 0) 9.0%; shrinking toward the overall mean instead, 7.2-8.2%.
const K = 2, KS = 3;
function fit(rs) {
  const mu = 0;
  const g = {};
  for (const gr of Object.keys(BRAND_GROUPS)) {
    const ys = rs.filter((r) => r.group === gr).map((r) => r.y);
    if (ys.length) g[gr] = (ys.reduce((a, b) => a + b, 0) + K * mu) / (ys.length + K);
  }
  const sg = {};
  for (const k of Object.keys(SEGMENTS)) {
    const res = rs.filter((r) => r.seg === k && g[r.group] != null).map((r) => r.y - g[r.group]);
    sg[k] = res.reduce((a, b) => a + b, 0) / (res.length + KS);
  }
  return { g, sg, predict: (r) => (g[r.group] ?? 0) + (g[r.group] != null ? sg[r.seg] ?? 0 : 0) };
}
const before = median(rows.map((r) => Math.abs(r.y)));
// hold out every year of a model at once, so a model never helps predict itself
const heldSigned = rows.filter((r) => r.group).map((r) => r.y - fit(rows.filter((o) => o.make !== r.make || o.model !== r.model)).predict(r));
const held = heldSigned.map(Math.abs);
// How far a model's own move sits from its group's: robust SD of those held-out residuals. The site adds
// it to the likely range of a car priced with these factors, since one factor per group can't know it.
const mid = median(heldSigned);
const FACTOR_SD = Math.round(1.4826 * median(heldSigned.map((x) => Math.abs(x - mid))) * 1000) / 1000;
const f = fit(rows);
const round = (x) => Math.round(x * 1000) / 1000;
const out = {};
for (const [g, lg] of Object.entries(f.g)) {
  const rs = rows.filter((r) => r.group === g);
  out[g] = { label: BRAND_GROUPS[g].label, factor: round(Math.exp(lg)), rows: rs.length, models: new Set(rs.map((r) => r.model)).size, sampled: [...new Set(rs.map((r) => r.make))] };
}
const segs = {};
for (const [k, ls] of Object.entries(f.sg)) segs[k] = { label: SEGMENTS[k].label, factor: round(Math.exp(ls)), rows: rows.filter((r) => r.seg === k).length };
market.groups = out;
market.factor_sd = FACTOR_SD;
market.segments = segs;
market.present_check = {
  source: "Edmunds average list prices of used model years, Raleigh, NC pages (dealer listings), viewed Sept–Dec 2026",
  rows: rows.length,
  models: new Set(rows.map((r) => r.make + "|" + r.model)).size,
  median_miss_before: Math.round(before * 1000) / 10,
  median_miss_after_held_out_model: Math.round(median(held) * 1000) / 10,
  factor_sd: FACTOR_SD,
  note: "Model-year averages across trims, compared with our estimate at the average mileage (trim and condition unknown, NC, clean title). Not the error on a single car.",
};
// Private sale and trade-in vs. dealer retail: Edmunds' clean-condition values for one trim of each of
// these model years (model/edmunds_tmv.csv). The estimate is pitched at a dealer ad; these scale it.
const tmv = fs.readFileSync(here + "edmunds_tmv.csv", "utf8").trim().split("\n").slice(1).map((l) => { const c = l.split(","); return { trade: +c.at(-4), priv: +c.at(-3), dealer: +c.at(-2) }; });
const ratios = (k) => tmv.map((t) => t[k] / t.dealer);
const r3 = (x) => Math.round(x * 1000) / 1000;
market.seller = {
  source: `Edmunds clean-condition Trade-In / Private Party / Dealer Retail values, one trim each of ${tmv.length} model years (Raleigh, NC pages)`,
  rows: tmv.length,
  private: r3(median(ratios("priv"))), private_range: [r3(Math.min(...ratios("priv"))), r3(Math.max(...ratios("priv")))],
  trade_in: r3(median(ratios("trade"))), trade_in_range: [r3(Math.min(...ratios("trade"))), r3(Math.max(...ratios("trade")))],
};
fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
for (const r of rows.sort((a, b) => a.group.localeCompare(b.group) || a.year - b.year)) console.log(r.group, r.seg, r.year, r.make, r.model, r.list, r.est, (r.est / r.list).toFixed(2));
console.log(JSON.stringify({ groups: out, segments: segs, ...market.present_check }, null, 1));
