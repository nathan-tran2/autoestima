// Present-day check: our estimates vs. Edmunds' average dealer list prices for used model years
// (Raleigh, NC pages, viewed Sept-Dec 2026; model/edmunds_raleigh.csv). Fits one factor per brand group
// (log mean of list/estimate), reports the error on held-out models, and writes the groups into market.json.
//   node model/present_check.mjs
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, BRAND_GROUPS, groupOf } from "../src/engine/estimator.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => { const b = fs.readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), market = data("market.json");
const { groups, present_check, ...baseMarket } = market; // estimates before any brand-group factor
const est = new Estimator({ ...idx, trees: decodeTrees(await bin(idx.bin)) }, data("meta.json"), { ...ri, trees: decodeTrees(await bin(ri.bin)) }, data("msrp.json"), baseMarket);

const rows = fs.readFileSync(here + "edmunds_raleigh.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, list, miles, viewed] = l.split(",");
  const r = est.estimate({ manufacturer: make, model, year: +year, odometer: +miles, state: "nc", title_status: "clean" }, 0);
  return { make, model, year: +year, list: +list, miles: +miles, viewed, est: r.estimate, group: groupOf(make), y: Math.log(+list / r.estimate) };
});
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const fitGroups = (rs) => Object.fromEntries(Object.keys(BRAND_GROUPS).map((g) => [g, rs.filter((r) => r.group === g)]).filter(([, rs]) => rs.length).map(([g, rs]) => [g, mean(rs.map((r) => r.y))]));

const before = median(rows.map((r) => Math.abs(r.y)));
// hold out every year of a model at once, so a model never helps predict itself
const loo = rows.map((r) => { const f = fitGroups(rows.filter((o) => o.make !== r.make || o.model !== r.model)); return Math.abs(r.y - (f[r.group] ?? 0)); });
const fit = fitGroups(rows);
const out = {};
for (const [g, lg] of Object.entries(fit)) {
  const rs = rows.filter((r) => r.group === g);
  out[g] = { label: BRAND_GROUPS[g].label, factor: Math.round(Math.exp(lg) * 1000) / 1000, rows: rs.length, sampled: [...new Set(rs.map((r) => r.make))] };
}
market.groups = out;
market.present_check = {
  source: "Edmunds average list prices of used model years, Raleigh, NC pages (dealer listings), viewed Sept–Dec 2026",
  rows: rows.length,
  median_miss_before: Math.round(before * 1000) / 10,
  median_miss_after_held_out_model: Math.round(median(loo) * 1000) / 10,
  note: "Model-year averages across trims, compared with our estimate at the average mileage (trim and condition unknown, NC, clean title).",
};
fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
for (const r of rows.sort((a, b) => a.group.localeCompare(b.group) || a.year - b.year)) console.log(r.group, r.year, r.make, r.model, r.list, r.est, (r.est / r.list).toFixed(2));
console.log(JSON.stringify({ groups: out, ...market.present_check }, null, 1));
