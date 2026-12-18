// Single-car check of today's estimates: individual used-car listings from Edmunds pages for four
// other metros (Dallas, Chicago, Los Angeles, Atlanta; model/edmunds_listings.csv, viewed Oct-Dec 2026),
// mostly models the present-day factors were not fit on. Nothing is fit here; it reports signed bias,
// median error and how often the asking price fell inside our likely range, with and without the
// brand and body-type factors, and writes the summary into market.json.
//   node model/listing_check.mjs
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => { const b = fs.readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json");
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const { groups, segments, present_check, listing_check, ...indexOnly } = market;
const withFactors = new Estimator(main, meta, ret, data("msrp.json"), market);
const plain = new Estimator(main, meta, ret, data("msrp.json"), indexOnly);
const fitted = new Set(fs.readFileSync(here + "edmunds_raleigh.csv", "utf8").trim().split("\n").slice(1).map((l) => l.split(",").slice(0, 2).join("|")));

const cars = fs.readFileSync(here + "edmunds_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, trim, miles, price, state] = l.split(",");
  const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive: /awd|4wd|4motion|4x4/i.test(trim) ? "4wd" : "" }, meta);
  return { make, model, year: +year, price: +price, inputs, seenInFit: fitted.has(`${make}|${model}`) };
});
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function score(est, rows) {
  const r = rows.map((c) => { const e = est.estimate(c.inputs, 0); return { d: Math.log(e.estimate / c.price), inRange: c.price >= e.low && c.price <= e.high }; });
  return { cars: rows.length, bias: Math.round(median(r.map((x) => x.d)) * 1000) / 10, median_miss: Math.round(median(r.map((x) => Math.abs(x.d))) * 1000) / 10, in_range: Math.round((r.filter((x) => x.inRange).length / r.length) * 1000) / 10 };
}
const fresh = cars.filter((c) => !c.seenInFit);
const out = {
  source: "Individual used-car listings on Edmunds pages for Dallas, Chicago, Los Angeles and Atlanta, viewed Oct–Dec 2026",
  models: new Set(cars.map((c) => c.make + c.model + c.year)).size,
  index_only: score(plain, cars),
  with_factors: score(withFactors, cars),
  with_factors_unseen_models: score(withFactors, fresh),
};
for (const k of new Set(cars.map((c) => `${c.year} ${c.make} ${c.model}`))) {
  const rs = cars.filter((c) => `${c.year} ${c.make} ${c.model}` === k);
  const a = score(plain, rs), b = score(withFactors, rs);
  console.log(k.padEnd(28), String(rs.length).padStart(3), "bias", String(a.bias).padStart(6), "->", String(b.bias).padStart(6), " in range", a.in_range, "->", b.in_range);
}
market.listing_check = out;
fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
console.log(JSON.stringify(out, null, 1));
