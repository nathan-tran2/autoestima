// Eighth fresh test, written down before any of its ads were collected (Dec 20, 2026, evening).
//
// Why: every test so far was picked to check one change. This one measures the site as it stands, on the
// kind of car most likely to be typed in that has no model correction yet: the 15 most common models in
// our 2021 training listings without one (leaving out sports and collector cars, commercial vans and
// models no longer sold by 2015), so the result isn't tilted toward models we've already fixed. Its
// ads also give those models their first dealer-ad evidence, but only after the test is scored.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported as is.
// - Same collection as the six Autotrader tests: dealer ads, model years Y and Y+1, two metros per model,
//   within 100 miles of the metro's ZIP, in the page's order, up to 12 a page; ads with no price, mileage
//   or distance skipped; "Used" ads only; an ad seen on an earlier page counted once; other models
//   (Escalade ESV, Golf GTI and R, F-250 with another name in the heading and the like) left out; the
//   metro's state used. If Autotrader's address for a model lands on a page for the whole make, the
//   model's own address is looked up and used.
// - Models: 2018 Ford F-250, 2018 Chevrolet Silverado 2500HD, 2018 Ram 3500, 2015 Chrysler Town &
//   Country, 2017 BMW X5, 2016 Cadillac Escalade, 2016 Chrysler 200, 2016 Jeep Patriot, 2017 Ford Fiesta,
//   2017 Mercedes-Benz E-Class (E 300), 2017 Ford Flex, 2017 Volkswagen Golf, 2018 Nissan Leaf, 2017
//   Hyundai Accent, 2016 Cadillac CTS. (Mazda3 was on the first list but already has a correction once
//   "mazda 3" and "mazda3" are read as one name, so the next model down took its place.)
// - Metros, two per model in that order, none searched before: Greeley, Cheyenne; Killeen, Wichita
//   Falls; Lawton, Joplin; Riverside, Long Beach; Stamford, Hicksville; Durham, Winston-Salem;
//   Chattanooga, Dalton; Johnstown, State College; Iowa City, Waterloo; Annapolis, Frederick; Battle
//   Creek, Muskegon; Santa Cruz, Salinas; Bend, Yakima; Gulfport, Hattiesburg; Concord NH, Nashua.
// - Scored, all planned: the typical miss and the share of asking prices inside the likely range
//   (target 80%) for the site as deployed, with page-bootstrap 90% intervals; the same without the make
//   factors, for reference; and the paste step, as before. There is no keep-or-drop rule: this test
//   measures, it doesn't decide.
//
//   node model/eighth_check.mjs            (prints the scores)
//   node model/eighth_check.mjs --write    (also stores them in public/data/market.json as eighth_check)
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
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const fast = (e) => {
  e.factors = () => [{ baseline: 0 }]; // only values and ranges are scored
  e.whatIf = () => [];
  e.valueCurve = () => [];
  return e;
};
// the model factors in force when this test ran
const checked = market.eighth_check?.model_factors_version ? Object.fromEntries(Object.entries(market.eighth_check.model_factors_version).map(([k, f]) => [k, { factor: f }])) : market.model_factors;
const site = fast(new Estimator(main, meta, ret, msrp, { ...market, recent_range: null, mileage_factor: null, state_factors: null, model_factors: checked }));
// for reference: without model factors, and without make or model factors
const { model_factors: _mdl, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...noModel } = market;
const previous = fast(new Estimator(main, meta, ret, msrp, noModel));
const { make_factors: _mf, ...noMake } = noModel;
const before = fast(new Estimator(main, meta, ret, msrp, noMake));
const HEAVY = ["f-250", "silverado 2500hd", "3500"];

const cars = fs.readFileSync(here + "eighth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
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
  const o = before.estimate(c.inputs, 0);
  const pv = previous.estimate(c.inputs, 0);
  Object.assign(c, {
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    d0: Math.log(o.estimate / c.price),
    dp: Math.log(pv.estimate / c.price),
    inPrev: c.price >= pv.low && c.price <= pv.high,
    inRange: c.price >= r.low && c.price <= r.high,
    inOld: c.price >= o.low && c.price <= o.high,
    collector: !!r.collector,
    dir: HEAVY.includes(c.model) ? "heavy_duty_trucks" : "everything_else",
  });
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
    median_miss_previous: r1(median(rows.map((c) => Math.abs(c.dp)))),
    median_miss_without: r1(median(rows.map((c) => Math.abs(c.d0)))),
    in_range: r1(rows.filter((c) => c.inRange).length / rows.length),
    in_range_previous: r1(rows.filter((c) => c.inPrev).length / rows.length),
    in_range_without: r1(rows.filter((c) => c.inOld).length / rows.length),
  };
}
function pastedScore(rows) {
  const p = rows.filter((c) => c.pasted);
  return { cars: p.length, median_miss: r1(median(p.map((c) => Math.abs(c.pasted.d)))), in_range: p.length ? r1(p.filter((c) => c.pasted.inRange).length / p.length) : null };
}
function interval(rows) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 13;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [], pin = [], gain = [], gainPrev = [];
  for (let b = 0; b < 2000; b++) {
    const draw = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const s = score(draw), ps = pastedScore(draw);
    miss.push(s.median_miss), inR.push(s.in_range), gain.push(Math.round((s.median_miss_without - s.median_miss) * 10) / 10), gainPrev.push(Math.round((s.median_miss_previous - s.median_miss) * 10) / 10);
    if (ps.in_range != null) pin.push(ps.in_range);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return { median_miss: [q(miss, 0.05), q(miss, 0.95)], miss_lowered_by: [q(gain, 0.05), q(gain, 0.95)], miss_lowered_vs_previous: [q(gainPrev, 0.05), q(gainPrev, 0.95)], in_range: [q(inR, 0.05), q(inR, 0.95)], pasted_in_range: [q(pin, 0.05), q(pin, 0.95)] };
}
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(34), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " previous", String(s.median_miss_previous).padStart(5), " without", String(s.median_miss_without).padStart(5), " in range", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 20, 2026",
  model_factors_version: Object.fromEntries(Object.entries(checked || {}).map(([k, v]) => [k, v.factor])),
  pages: new Set(cars.map((c) => c.page)).size,
  models: new Set(cars.map((c) => `${c.make} ${c.model}`)).size,
  collector_flagged: cars.length - everyday.length,
  factor_sd: market.factor_sd,
  pasted_band: band,
  result: { ...score(everyday), interval_90: interval(everyday) },
  by_group: Object.fromEntries(["heavy_duty_trucks", "everything_else"].map((d) => [d, everyday.some((c) => c.dir === d) ? score(everyday.filter((c) => c.dir === d)) : null])),
  pasted: pastedScore(everyday),
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.eighth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.eighth_check");
}
