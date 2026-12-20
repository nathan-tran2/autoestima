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
//
// Amended Dec 19, before any ad was priced: Cars.com showed a bot check after 4 pages, and those pages
// held only 0-5 ads each within 50 miles (dealers carry few of one 2015-2020 model year), so the 9
// Cars.com ads collected are dropped unscored and the test moves to Autotrader with more room:
// - Model years Y and Y+1 for each model above (2017-2018 Pathfinder, and so on).
// - Two metros per model: the one above plus Memphis, Omaha, Boise, Cleveland, Austin, Spokane, Grand
//   Rapids, Tulsa, Louisville, Reno, Orlando, Baltimore, Fresno, El Paso, Madison and Norfolk, in the
//   same order.
// - Ads within 100 miles of the metro's ZIP, in the page's order, up to 12 a page. Autotrader cards show
//   mileage in thousands (77K) and no dealer state, so the metro's state is used.
// What collecting turned up, applied by the rules above: 36 ads that showed up on two pages (nearby
// metros) are counted once, 4 Atlas Cross Sports count as another model, and no 2015-2016 Impala was
// listed within 100 miles of Albuquerque or El Paso. That leaves 187 ads, 15 models, 28 pages.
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
const { make_factors: _makeFactors, model_factors: _modelFactors, ...asTested } = market; // as this check ran: before the make correction (model/make_calibrate.mjs)
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const site = new Estimator(main, meta, ret, data("msrp.json"), asTested);
// for reference only: the same estimate with the range not widened for between-model doubt
const narrow = new Estimator(main, meta, ret, data("msrp.json"), { ...asTested, factor_sd: 0 });

const cars = fs.readFileSync(here + "fresh_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, trim, miles, price, state, city] = l.split(",");
  const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive: /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd/i.test(trim) ? "4wd" : "" }, meta);
  return { make, model, year: +year, price: +price, city, inputs, page: `${make} ${model} · ${city}` };
});
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
for (const c of cars) {
  for (const [k, est] of [["site", site], ["narrow", narrow]]) {
    const e = est.estimate(c.inputs, 0);
    c[k] = { est: e.estimate, d: Math.log(e.estimate / c.price), inRange: c.price >= e.low && c.price <= e.high, collector: !!e.collector, support: e.support?.level };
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
  source: "Dealer ads on Autotrader within 100 miles of 32 metros (none used in earlier checks), viewed Dec 19, 2026",
  frozen_at: "b45748a",
  pages: new Set(cars.map((c) => c.page)).size,
  models: new Set(cars.map((c) => `${c.make} ${c.model}`)).size,
  collector_flagged: cars.length - everyday.length,
  result: { ...score(everyday, "site"), interval_90: clusterInterval(everyday, "site") },
  in_range_before_widening: score(everyday, "narrow").in_range,
};

// Added after the main result above, so not part of the plan: how much the site's "check against
// today's ads" step helps. For each ad, the next 3 ads on the same page (wrapping around) stand in for
// ads the user pastes; as in src/components/RecentComps.jsx, the estimate is scaled by the median of
// their asking price / our estimate, leaving out ratios outside 0.4-2.5, and needs at least 2 of them.
function withPasted(rows, n = 3) {
  const res = [];
  for (const p of new Set(rows.map((c) => c.page))) {
    const pg = rows.filter((c) => c.page === p);
    if (pg.length < 3) continue;
    pg.forEach((c, i) => {
      const others = [1, 2, 3].slice(0, n).map((k) => pg[(i + k) % pg.length]).filter((o) => o !== c);
      const ratios = others.map((o) => o.price / o.site.est).filter((r) => r > 0.4 && r < 2.5);
      if (ratios.length < 2) return;
      const adj = c.site.est * median(ratios);
      res.push({ page: p, d: Math.log(adj / c.price), before: Math.abs(c.site.d) });
    });
  }
  return { cars: res.length, pages: new Set(res.map((r) => r.page)).size, median_miss_before: r1(median(res.map((r) => r.before))), median_miss_after: r1(median(res.map((r) => Math.abs(r.d)))), within_10pct_after: r1(res.filter((r) => Math.abs(r.d) < Math.log(1.1)).length / res.length) };
}
out.with_3_pasted_ads = withPasted(everyday);
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.fresh_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.fresh_check");
}
