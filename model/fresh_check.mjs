// Second fresh test of today's estimates, set up before any ads were collected (Dec 19, 2026).
//
// Why: the Dec 18 Cars.com test (carscom_check.mjs) found the 80% likely range held only 72% of ads,
// and the range was then widened using that same test, so its 80% after widening is a second look,
// not a clean result. This test checks the widened range, and everything else, on ads nobody has seen.
//
// Plan, fixed before collecting:
// - Code and data frozen at commit b45748a (deploy #254). Nothing is fit or tuned on these ads, and the
//   result is reported as is, good or bad.
// - 16 model years, one per model, none of which any earlier check or fit used (not the Edmunds
//   model-year fit, the Edmunds ads, the Dec 18 Cars.com ads or the collector sets): 2017 Nissan
//   Pathfinder, 2020 Kia Telluride, 2019 Honda HR-V, 2018 Mazda CX-9, 2019 Subaru Ascent, 2019 VW
//   Atlas, 2019 Chevrolet Blazer, 2019 Ford Ranger, 2018 Jeep Compass, 2016 Buick Enclave, 2018
//   Chrysler Pacifica, 2018 Volvo XC60, 2018 Ford Expedition, 2015 Chevrolet Impala, 2019 Nissan
//   Frontier, 2017 Infiniti QX60.
// - Each in its own metro, none used before: Nashville, Kansas City, Salt Lake City, Pittsburgh, San
//   Antonio, Portland, Detroit, St. Louis, Indianapolis, Las Vegas, Tampa, Philadelphia, Sacramento,
//   Albuquerque, Milwaukee, Richmond.
// - Up to 12 dealer ads per page from a Cars.com used-car search (50 miles around the city), in the
//   page's own order, skipping only ads with no price or no mileage, duplicates, and other models.
// - Each ad is priced from its year, model, first trim word, mileage and state, as typed into the site.
// - Scored: median miss, lean, and the share of asking prices inside the 80% likely range, with 90%
//   intervals from resampling whole pages. Collector-flagged cars would be counted separately (none
//   of these models are on the list).
//
//   node model/fresh_check.mjs            (prints the scores)
//   node model/fresh_check.mjs --write    (also stores them in public/data/market.json as fresh_check)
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
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json");
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const site = new Estimator(main, meta, ret, data("msrp.json"), market);
// for reference only: the same estimate with the range not widened for between-model doubt
const narrow = new Estimator(main, meta, ret, data("msrp.json"), { ...market, factor_sd: 0 });

const cars = fs.readFileSync(here + "fresh_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, trim, miles, price, state, city] = l.split(",");
  const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive: /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd/i.test(trim) ? "4wd" : "" }, meta);
  return { make, model, year: +year, price: +price, city, inputs, page: `${year} ${make} ${model}` };
});
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
for (const c of cars) {
  for (const [k, est] of [["site", site], ["narrow", narrow]]) {
    const e = est.estimate(c.inputs, 0);
    c[k] = { d: Math.log(e.estimate / c.price), inRange: c.price >= e.low && c.price <= e.high, collector: !!e.collector, support: e.support?.level };
  }
}
function score(rows, k) {
  const r = rows.map((c) => c[k]);
  return { cars: rows.length, bias: r1(median(r.map((x) => x.d))), median_miss: r1(median(r.map((x) => Math.abs(x.d)))), in_range: r1(r.filter((x) => x.inRange).length / r.length) };
}
function clusterInterval(rows, k) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [];
  for (let b = 0; b < 2000; b++) {
    const draw = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const sc = score(draw, k);
    miss.push(sc.median_miss), inR.push(sc.in_range);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return { median_miss: [q(miss, 0.05), q(miss, 0.95)], in_range: [q(inR, 0.05), q(inR, 0.95)] };
}
const everyday = cars.filter((c) => !c.site.collector);
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p), s = score(rs, "site");
  console.log(p.padEnd(30), rs[0].city.padEnd(16), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in range", s.in_range);
}
const out = {
  source: "Dealer ads on Cars.com used-car searches around Nashville, Kansas City, Salt Lake City, Pittsburgh, San Antonio, Portland, Detroit, St. Louis, Indianapolis, Las Vegas, Tampa, Philadelphia, Sacramento, Albuquerque, Milwaukee and Richmond, viewed Dec 19, 2026",
  frozen_at: "b45748a",
  models: new Set(cars.map((c) => c.page)).size,
  collector_flagged: cars.length - everyday.length,
  result: { ...score(everyday, "site"), interval_90: clusterInterval(everyday, "site") },
  in_range_before_widening: score(everyday, "narrow").in_range,
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.fresh_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.fresh_check");
}
