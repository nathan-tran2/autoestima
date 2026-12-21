// Fifth fresh test, written down before any of its ads were collected (Dec 20, 2026, overnight).
//
// Why: model/make_calibrate.mjs added a correction per make on top of the brand-group factor (Nissan
// x0.84, Infiniti x0.85, Audi x0.86, Subaru x0.92, Honda x0.94 ... Chevrolet x1.07, GMC x1.07, Volvo
// x1.08), fit on every dealer-price set we have, all four fresh tests included. Leaving one model out at a
// time, it lowered the typical miss on those fresh ads from 13.8% to 12.9%, but that's still spent data.
// This test checks it on models none of those sets has, at any model year.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file (the make factors are in that commit's
//   public/data/market.json). Nothing is fit or tuned on these ads, and the result is reported as is.
// - Same collection as the three Autotrader tests: dealer ads, model years Y and Y+1, two metros per
//   model, within 100 miles of the metro's ZIP, in the page's order, up to 12 a page; ads with no price,
//   mileage or distance skipped; "Used" ads only, as before; an ad seen on an earlier page counted once;
//   other models (Versa Note, MKZ Hybrid, A3 Sportback e-tron, S60 Cross Country and the like) left out;
//   the metro's state used. If Autotrader's address for a model lands on a page for the whole make, the
//   model's own address is looked up and used, as for the GLC 300 on Dec 20.
// - 15 models none of our checks or fits has used, chosen so the correction is tested where it moves
//   prices: down for 2019 Nissan Kicks, 2018 Nissan Versa, 2018 Infiniti Q50, 2018 Audi A3, 2018 Subaru
//   Legacy, 2018 Honda Ridgeline, 2019 Honda Passport; up for 2018 Ford EcoSport, 2018 Chevrolet
//   Impala, 2018 GMC Canyon, 2017 Volvo S60; about unchanged for 2018 Toyota C-HR, 2018 Kia Sedona,
//   2018 Mazda CX-3, 2018 Lincoln MKZ.
// - Metros, two per model in that order, none used before: Charlotte, Columbia SC; Houston, Corpus
//   Christi; Minneapolis, Madison; New Haven, Trenton; Burlington VT, Bangor; Baton Rouge, Lafayette LA;
//   Norfolk, Wilmington NC; Lansing, South Bend; Cedar Rapids, Davenport; Lubbock, El Paso; Santa
//   Barbara, Modesto; Sioux Falls, Fargo; Macon, Myrtle Beach; Salem OR, Medford; Akron, Scranton.
// - Scored, all planned:
//   1. The typical miss with the make correction (the site as deployed) and without it (the engine
//      before this commit), on the same ads, with a 90% interval for the difference from resampling
//      whole pages. The correction counts as working if the miss is lower with it.
//   2. The same split by the direction the correction moves a make: down, up, about unchanged.
//   3. Share of asking prices inside the likely range (target 80%), with and without the correction.
//   4. The paste step, as before (the make correction cancels out of it, so it should be unchanged).
//
//   node model/fifth_check.mjs            (prints the scores)
//   node model/fifth_check.mjs --write    (also stores them in public/data/market.json as fifth_check)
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
// this check ran before the model factors (model/model_calibrate.mjs): price without them
const { model_factors: _mdl, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...m0 } = market;
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const fast = (e) => {
  e.factors = () => [{ baseline: 0 }]; // only values and ranges are scored
  e.whatIf = () => [];
  e.valueCurve = () => [];
  return e;
};
// the make factors the fifth test checked (refit afterwards; model/make_calibrate.mjs)
const checkedFactors = (m) => (m.fifth_check?.make_factors_version ? Object.fromEntries(Object.entries(m.fifth_check.make_factors_version).map(([k, f]) => [k, { factor: f }])) : m.make_factors);
const site = fast(new Estimator(main, meta, ret, msrp, { ...m0, make_factors: checkedFactors(market) }));
// the engine before this commit: no make correction
const { make_factors: _mf, ...noMake } = m0;
const before = fast(new Estimator(main, meta, ret, msrp, noMake));
const DIRECTION = { nissan: "down", infiniti: "down", audi: "down", subaru: "down", honda: "down", ford: "up", chevrolet: "up", gmc: "up", volvo: "up", toyota: "flat", kia: "flat", mazda: "flat", lincoln: "flat" };

const cars = fs.readFileSync(here + "fifth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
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
  Object.assign(c, {
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    d0: Math.log(o.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    inOld: c.price >= o.low && c.price <= o.high,
    collector: !!r.collector,
    dir: DIRECTION[c.make] || "flat",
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
    median_miss_without: r1(median(rows.map((c) => Math.abs(c.d0)))),
    in_range: r1(rows.filter((c) => c.inRange).length / rows.length),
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
  const miss = [], inR = [], pin = [], gain = [];
  for (let b = 0; b < 2000; b++) {
    const draw = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const s = score(draw), ps = pastedScore(draw);
    miss.push(s.median_miss), inR.push(s.in_range), gain.push(Math.round((s.median_miss_without - s.median_miss) * 10) / 10);
    if (ps.in_range != null) pin.push(ps.in_range);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return { median_miss: [q(miss, 0.05), q(miss, 0.95)], miss_lowered_by: [q(gain, 0.05), q(gain, 0.95)], in_range: [q(inR, 0.05), q(inR, 0.95)], pasted_in_range: [q(pin, 0.05), q(pin, 0.95)] };
}
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(34), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " without", String(s.median_miss_without).padStart(5), " in range", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 20, 2026",
  make_factors_version: Object.fromEntries(Object.entries(checkedFactors(market) || {}).map(([k, v]) => [k, v.factor])),
  pages: new Set(cars.map((c) => c.page)).size,
  models: new Set(cars.map((c) => `${c.make} ${c.model}`)).size,
  collector_flagged: cars.length - everyday.length,
  factor_sd: market.factor_sd,
  pasted_band: band,
  result: { ...score(everyday), interval_90: interval(everyday) },
  by_direction: Object.fromEntries(["down", "up", "flat"].map((d) => [d, everyday.some((c) => c.dir === d) ? score(everyday.filter((c) => c.dir === d)) : null])),
  pasted: pastedScore(everyday),
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.fifth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.fifth_check");
}
