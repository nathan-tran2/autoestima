// Third fresh test, written down before any of its ads were collected (night of Dec 19, 2026).
//
// Why: the Dec 18 and Dec 19 tests both found the likely range too narrow, so model/range_calibrate.mjs
// used their ads to widen it (factor_sd 0.123 -> 0.17, now for every car, not only brand-group ones)
// and to set a likely range for the paste-today's-ads number (pasted_band). Those ads are spent. This
// test checks both on ads nobody has looked at.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads, and
//   the result is reported as is, good or bad. If the range holds well under or over 80%, About and the
//   README say so; it is not recalibrated on these ads.
// - Same collection as the Dec 19 test: Autotrader dealer ads, model years Y and Y+1, two metros per
//   model, within 100 miles of the metro's ZIP, in the page's order, up to 12 a page; ads with no price,
//   mileage or distance skipped; an ad seen on an earlier page counted once; other models (Yukon XL,
//   Outlander Sport, and the like) left out; the metro's state used.
// - 15 models none of our checks or fits has used, at any model year: 2018 Toyota Tundra, 2018 Nissan
//   Maxima, 2019 Jeep Renegade, 2018 Ram 2500, 2018 GMC Yukon, 2018 Dodge Durango, 2019 Kia Forte, 2018
//   Subaru Legacy, 2018 Volkswagen Passat, 2018 BMW X5, 2019 Acura RDX, 2019 Buick Encore, 2018
//   Chevrolet Suburban, 2019 Mitsubishi Outlander, 2018 Volvo XC90.
// - Metros, two per model in that order, none used before: Buffalo, Hartford; Birmingham, Jacksonville;
//   Charleston, Knoxville; Lexington, Cincinnati; Des Moines, Wichita; Little Rock, Jackson; Baton Rouge,
//   Oklahoma City; Lubbock, Corpus Christi; Tucson, Colorado Springs; Billings, Fargo; Sioux Falls,
//   Harrisburg; Syracuse, Springfield MO; Fort Wayne, Savannah; Providence, Greenville; Toledo, Shreveport.
// - Scored, all planned:
//   1. Share of asking prices inside the likely range as the site now shows it (target 80%), with a 90%
//      interval from resampling whole pages; the typical miss and lean of the estimate.
//   2. For comparison, the share inside the range as it was before tonight (0.123, brand-group cars only).
//   3. The paste step: each ad's estimate scaled by the next 3 ads on its page (as RecentComps does), its
//      typical miss, and the share of asking prices inside the pasted range (target 80%).
//
//   node model/third_check.mjs            (prints the scores)
//   node model/third_check.mjs --write    (also stores them in public/data/market.json as third_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, groupOf } from "../src/engine/estimator.js";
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
const fast = (e) => {
  e.factors = () => [{ baseline: 0 }]; // only values and ranges are scored
  e.whatIf = () => [];
  e.valueCurve = () => [];
  return e;
};
const site = fast(new Estimator(main, meta, ret, msrp, asTested));
// the range as it was before tonight: 0.123, and only for cars in a brand group
const oldGroup = fast(new Estimator(main, meta, ret, msrp, { ...asTested, factor_sd: 0.123 }));
const oldOther = fast(new Estimator(main, meta, ret, msrp, { ...asTested, factor_sd: 0 }));

const cars = fs.readFileSync(here + "third_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, trim, miles, price, state, city] = l.split(",");
  const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
  const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
  return { make, model, price: +price, city, inputs, page: `${make} ${model} · ${city}` };
});
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
for (const c of cars) {
  const r = site.estimate(c.inputs, 0);
  const o = (groupOf(c.make) ? oldGroup : oldOther).estimate(c.inputs, 0);
  Object.assign(c, { est: r.estimate, d: Math.log(r.estimate / c.price), inRange: c.price >= r.low && c.price <= r.high, inOld: c.price >= o.low && c.price <= o.high, collector: !!r.collector });
}
const everyday = cars.filter((c) => !c.collector);

// 3: the paste step and its range
const band = market.pasted_band;
for (const p of new Set(everyday.map((c) => c.page))) {
  const pg = everyday.filter((c) => c.page === p);
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    const ratios = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((r) => r > 0.4 && r < 2.5);
    if (ratios.length < 3) return;
    const v = c.est * median(ratios);
    c.pasted = { d: Math.log(v / c.price), inRange: c.price >= v * Math.exp(band.q10) && c.price <= v * Math.exp(band.q90) };
  });
}

function score(rows) {
  return {
    cars: rows.length,
    bias: r1(median(rows.map((c) => c.d))),
    median_miss: r1(median(rows.map((c) => Math.abs(c.d)))),
    in_range: r1(rows.filter((c) => c.inRange).length / rows.length),
    in_range_before_tonight: r1(rows.filter((c) => c.inOld).length / rows.length),
  };
}
function pastedScore(rows) {
  const p = rows.filter((c) => c.pasted);
  return { cars: p.length, median_miss: r1(median(p.map((c) => Math.abs(c.pasted.d)))), in_range: p.length ? r1(p.filter((c) => c.pasted.inRange).length / p.length) : null };
}
function interval(rows) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 11;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [], pin = [];
  for (let b = 0; b < 2000; b++) {
    const draw = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const s = score(draw), ps = pastedScore(draw);
    miss.push(s.median_miss), inR.push(s.in_range);
    if (ps.in_range != null) pin.push(ps.in_range);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return { median_miss: [q(miss, 0.05), q(miss, 0.95)], in_range: [q(inR, 0.05), q(inR, 0.95)], pasted_in_range: [q(pin, 0.05), q(pin, 0.95)] };
}
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(34), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in range", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 19-20, 2026",
  pages: new Set(cars.map((c) => c.page)).size,
  models: new Set(cars.map((c) => `${c.make} ${c.model}`)).size,
  collector_flagged: cars.length - everyday.length,
  factor_sd: market.factor_sd,
  pasted_band: band,
  result: { ...score(everyday), interval_90: interval(everyday) },
  pasted: pastedScore(everyday),
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.third_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.third_check");
}
