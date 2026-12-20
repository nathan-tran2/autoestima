// Independent check of today's estimates on a different source: individual dealer listings from
// Cars.com search pages (model/carscom_listings.csv, viewed Dec 18 2026) for 17 model years in nine
// metros (Seattle, Denver, Miami, Columbus, Boston, Phoenix, Minneapolis, Charlotte, Houston), none of
// them models or sites the present-day factors were fit or checked on before. Nothing is fit here: the
// factors are frozen. Same scores as listing_check.mjs, written into market.json as carscom_check.
//   node model/carscom_check.mjs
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
const { make_factors: _makeFactors, model_factors: _modelFactors, ...asTested } = market; // as this check ran: before the make correction (model/make_calibrate.mjs)
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const { groups, segments, present_check, listing_check, carscom_check, ...indexOnly } = asTested;
const withFactors = new Estimator(main, meta, ret, data("msrp.json"), asTested);
const plain = new Estimator(main, meta, ret, data("msrp.json"), indexOnly);
// the same factors with the range not widened for between-model doubt (factor_sd), as first tested
const narrow = new Estimator(main, meta, ret, data("msrp.json"), { ...asTested, factor_sd: 0 });
const fitted = new Set(fs.readFileSync(here + "edmunds_raleigh.csv", "utf8").trim().split("\n").slice(1).map((l) => l.split(",").slice(0, 2).join("|")));

const cars = fs.readFileSync(here + "carscom_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, trim, miles, price, state] = l.split(",");
  const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive: /awd|4wd|4motion|4x4|xdrive|quattro|z71|zr2/i.test(trim) ? "4wd" : "" }, meta);
  return { make, model, year: +year, price: +price, inputs, seenInFit: fitted.has(`${make}|${model}`) };
});
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// price every ad once with each estimator, then score subsets from those results
for (const c of cars) {
  for (const [k, est] of [["plain", plain], ["fac", withFactors], ["narrow", narrow]]) {
    const e = est.estimate(c.inputs, 0);
    c[k] = { d: Math.log(e.estimate / c.price), inRange: c.price >= e.low && c.price <= e.high };
  }
  c.page = `${c.year} ${c.make} ${c.model}`;
}
const r1 = (x) => Math.round(x * 1000) / 10;
function score(rows, k) {
  const r = rows.map((c) => c[k]);
  return { cars: rows.length, bias: r1(median(r.map((x) => x.d))), median_miss: r1(median(r.map((x) => Math.abs(x.d)))), in_range: r1(r.filter((x) => x.inRange).length / r.length) };
}
// ads on one page share a model year and a market, so their errors move together; resample whole pages
// (2,000 draws, fixed seed) for an honest 90% interval
function clusterInterval(rows, k) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const miss = [], inR = [];
  for (let b = 0; b < 2000; b++) {
    const draw = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const sc = score(draw, k);
    miss.push(sc.median_miss), inR.push(sc.in_range);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return { median_miss: [q(miss, 0.05), q(miss, 0.95)], in_range: [q(inR, 0.05), q(inR, 0.95)] };
}
const fresh = cars.filter((c) => !c.seenInFit);
const out = {
  source: "Individual dealer listings on Cars.com search pages for Seattle, Denver, Miami, Columbus, Boston, Phoenix, Minneapolis, Charlotte and Houston, viewed Dec 18, 2026",
  models: new Set(cars.map((c) => c.page)).size,
  index_only: score(cars, "plain"),
  with_factors: { ...score(cars, "fac"), interval_90: clusterInterval(cars, "fac") },
  in_range_before_widening: score(cars, "narrow").in_range,
  with_factors_unseen_models: score(fresh, "fac"),
};
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p);
  const a = score(rs, "plain"), b = score(rs, "fac");
  console.log(p.padEnd(28), String(rs.length).padStart(3), "bias", String(a.bias).padStart(6), "->", String(b.bias).padStart(6), " in range", a.in_range, "->", b.in_range);
}
market.carscom_check = out;
fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
console.log(JSON.stringify(out, null, 1));
