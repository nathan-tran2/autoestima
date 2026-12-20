// Sets how wide today's likely range is, from the fresh dealer-ad tests that are already spent:
// the Dec 18 Cars.com ads (model/carscom_listings.csv) and the Dec 19 and Dec 20 Autotrader ads
// (model/fresh_listings.csv, model/third_listings.csv). A whole model's price can sit well above or
// below where the 2021 model, the index and the brand factor put it, and how far varies a lot from one
// set of models to the next: with the range as first widened (0.123), 72% and 65% of the first two sets
// fell inside a range meant to hold 80%. History:
// - Dec 19 night: fit to the first two sets -> 0.17. The third set, untouched until then, held 94.5%.
// - Dec 20: fit to all three (470 ads, 43 models) -> the value stored now. A fourth set, planned before
//   its ads were collected, checks it (model/fourth_check.mjs).
// Every set used here no longer counts as a test.
//
// Two numbers, both stored in public/data/market.json:
// - factor_sd: the spread of that model-level move, in log price. The estimator widens every car's
//   2021 error band by sqrt(1 + (factor_sd / band sigma)^2) (src/engine/estimator.js, widen). Rule:
//   the smallest value, in steps of 0.01, at which the pooled ads land inside the range at least 80% of
//   the time. As a cross-check it prints the spread of the per-page median misses, which estimates the
//   same thing directly.
// - pasted_band: the 10th and 90th percentiles of asking price / (estimate scaled by 3 other ads for
//   the same model), the way the site's paste-today's-ads step scales it (src/components/RecentComps.jsx).
//   The site shows it as a likely range once 3 or more ads are in use.
//
//   node model/range_calibrate.mjs            (prints)
//   node model/range_calibrate.mjs --write    (stores factor_sd, pasted_band and range_calibration)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => {
  const b = fs.readFileSync(dir + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json"), msrp = data("msrp.json");
const { make_factors: _makeFactors, model_factors: _modelFactors, ...asTested } = market; // as this check ran: before the make correction (model/make_calibrate.mjs)
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const estimator = (sd) => {
  const e = new Estimator(main, meta, ret, msrp, { ...asTested, factor_sd: sd });
  e.factors = () => [{ baseline: 0 }]; // only values and ranges are needed here
  e.whatIf = () => [];
  e.valueCurve = () => [];
  return e;
};

// the same inputs the two test scripts typed in
const read = (f, src, pageOf) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
    return { src, make, model, price: +price, inputs, page: pageOf({ make, model, year, city }) };
  });
const cars = [
  ...read("carscom_listings.csv", "Cars.com, Dec 18", (c) => `${c.year} ${c.make} ${c.model}`),
  ...read("fresh_listings.csv", "Autotrader, Dec 19", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...read("third_listings.csv", "Autotrader, Dec 20", (c) => `${c.make} ${c.model} · ${c.city}`),
];
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (a, p) => {
  const s = [...a].sort((x, y) => x - y), i = p * (s.length - 1), lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};
const r3 = (x) => Math.round(x * 1000) / 1000;

const base = estimator(0);
for (const c of cars) {
  const r = base.estimate(c.inputs, 0);
  c.est = r.estimate;
  c.collector = !!r.collector;
}
const ok = cars.filter((c) => !c.collector);

// cross-check: spread of the per-page median misses (log), less a rough allowance for sampling noise
const pages = [...new Set(ok.map((c) => c.page))].map((p) => ok.filter((c) => c.page === p));
const leans = pages.map((pg) => median(pg.map((c) => Math.log(c.price / c.est))));
const mean = leans.reduce((a, x) => a + x, 0) / leans.length;
const pageSd = Math.sqrt(leans.reduce((a, x) => a + (x - mean) ** 2, 0) / (leans.length - 1));

// factor_sd: smallest step with pooled coverage >= 80%
const coverage = (sd) => {
  const e = estimator(sd);
  const by = {};
  for (const c of ok) {
    const r = e.estimate(c.inputs, 0);
    (by[c.src] ||= [0, 0])[0] += c.price >= r.low && c.price <= r.high;
    by[c.src][1]++;
  }
  const all = Object.values(by).reduce((a, [i, n]) => [a[0] + i, a[1] + n], [0, 0]);
  return { all: (100 * all[0]) / all[1], by: Object.fromEntries(Object.entries(by).map(([k, [i, n]]) => [k, Math.round((1000 * i) / n) / 10])) };
};
const before = coverage(market.factor_sd ?? 0);
let sd = 0.1, cov;
for (; sd <= 0.4001; sd = Math.round((sd + 0.01) * 100) / 100) {
  cov = coverage(sd);
  if (cov.all >= 80) break;
}

// pasted_band: each ad against the next 3 on its page (wrapping), as the paste step scales it
const logs = [];
for (const pg of pages) {
  if (pg.length < 4) continue; // needs 3 others
  pg.forEach((c, i) => {
    const ratios = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((r) => r > 0.4 && r < 2.5);
    if (ratios.length < 3) return;
    logs.push(Math.log(c.price / (c.est * median(ratios))));
  });
}
const out = {
  from: "Dec 18 Cars.com ads (138), Dec 19 Autotrader ads (187) and Dec 20 Autotrader ads (145), all already used as tests",
  ads: ok.length,
  pages: pages.length,
  factor_sd_before: market.factor_sd,
  in_range_before: { all: Math.round(before.all * 10) / 10, ...before.by },
  factor_sd: sd,
  in_range_after: { all: Math.round(cov.all * 10) / 10, ...cov.by },
  page_lean_sd: r3(pageSd),
  pasted: { ads: logs.length, q10: r3(quantile(logs, 0.1)), q90: r3(quantile(logs, 0.9)), median_miss: Math.round(median(logs.map(Math.abs)) * 1000) / 10 },
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.factor_sd = sd;
  market.pasted_band = { q10: out.pasted.q10, q90: out.pasted.q90, ads: 3 };
  market.range_calibration = { ...out, history: [{ when: "Dec 19 night", from: "Dec 18 and Dec 19 tests (325 ads)", factor_sd: 0.17, pasted: { q10: -0.195, q90: 0.206 } }, { when: "Dec 20", from: "all three fresh tests (470 ads)", factor_sd: sd, pasted: { q10: out.pasted.q10, q90: out.pasted.q90 } }] };
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored factor_sd, pasted_band and range_calibration in market.json");
}
