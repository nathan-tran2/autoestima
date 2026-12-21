// Ninth fresh test, written down before any of its ads were collected (Dec 20, 2026, late evening).
//
// Why: after the eighth test, two things changed that no fresh ad has checked. (1) model/model_calibrate.mjs
// was refit with the eighth test's ads, which gave 14 more models a correction (Ram 3500 +20%, Jeep Patriot
// +21%, Silverado 2500HD -12% and so on; the Accent's and Fiesta's from one ad each). (2) Each model's range
// is now widened by how far its dealer ads scatter around their page's middle (`spread` in
// market.model_factors, capped at 1.5x), mostly for heavy-duty pickups, which held only 55% inside the
// range in the eighth test. This test checks both, on model years those ads didn't cover.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported and the rules below are applied.
// - Same collection as the Autotrader tests: dealer ads, model years Y and Y+1, two metros per model,
//   within 100 miles of the metro's ZIP, in the page's order, up to 12 a page; ads with no price, mileage
//   or distance skipped; "Used" ads only (not "Certified"); the heading must be exactly the year and the
//   model (so no F-250 with another name in the heading, Golf GTI or SportWagen, E 450 or E 43); a trim
//   line that starts with a digit is left blank, as the in-page script does; an ad seen on an earlier page
//   counted once; the metro's state used. If Autotrader's address for a model lands on a page for the
//   whole make, the model's own address is looked up and used.
// - Models (15 searches, 13 models):
//   heavy-duty pickups: 2016 Ford F-250, 2016 Chevrolet Silverado 2500HD, 2016 Ram 3500, 2020 Ford F-250,
//     2020 Ram 3500;
//   newly corrected: 2014 Jeep Patriot, 2018 Mercedes-Benz E-Class (E 300), 2015 BMW X5, 2015 Ford Flex,
//     2019 Hyundai Accent, 2015 Ford Fiesta, 2015 Volkswagen Golf;
//   range widened, corrected before: 2020 Ford EcoSport, 2021 Chevrolet Blazer, 2019 Nissan Pathfinder.
// - Metros, two per search in that order, none searched before: Victoria TX, Great Falls MT; Lake Charles,
//   Casper; Grand Island, Hutchinson; Rapid City, Texarkana; Bismarck, Longview; Altoona, Terre Haute;
//   Panama City, Charlottesville; Harrisonburg, Grand Junction; Mansfield OH, La Crosse; Tupelo, Visalia;
//   Bowling Green KY, Elmira; Redding, Pittsfield; Dothan, Wausau; Clarksville, Las Cruces; Fayetteville NC,
//   Kennewick.
// - Scored: the typical miss and the share inside the range for the site as deployed (eighth refit plus
//   spread), for the site before the refit (model factors as after the seventh test, no spread), and with
//   no model factors; page-bootstrap 90% intervals; the paste step, as before.
// - Rules, decided now:
//   (a) The refit's corrections stay unless, on the heavy-duty and newly corrected ads, the 90% interval of
//       its gain over the version before (typical miss before minus after) lies wholly below zero. If it
//       does, those models go back to the version before.
//   (b) The range spread stays if, on ads of models it widens by 10% or more, the share inside the range
//       with it is no further from 80% than without it (same factors). Otherwise it comes out.
//   Like the seventh and eighth, this test stays out of the pooled headline: its models were picked.
//
//   node model/ninth_check.mjs            (prints the scores)
//   node model/ninth_check.mjs --write    (also stores them in public/data/market.json as ninth_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { earlierFiles } from "./test_order.mjs";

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
// the model factors (and spreads) in force when this test ran
const tested = market.ninth_check?.model_factors_version
  ? Object.fromEntries(Object.entries(market.ninth_check.model_factors_version).map(([k, v]) => [k, typeof v === "number" ? { factor: v } : { ...v }]))
  : market.model_factors;
// as tested: no age factor yet (market.age_factor came after the fifteenth test; this test had 2014 Patriots)
// as it ran: before the age factor and the newest-years settings (market.newer, market.new_factor)
const { model_factors: _mdl, age_factor: _age, newer: _nw, new_factor: _nf, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...noModel } = market;
const site = fast(new Estimator(main, meta, ret, msrp, { ...noModel, model_factors: tested }));
const noSpread = fast(new Estimator(main, meta, ret, msrp, { ...noModel, model_factors: Object.fromEntries(Object.entries(tested).map(([k, { spread: _s, ...f }]) => [k, f])) }));
// the version before the eighth refit: as after the seventh test, no spread
const prevFactors = Object.fromEntries(Object.entries(market.model_calibration.after_seventh.factors).map(([k, f]) => [k, { factor: f }]));
const previous = fast(new Estimator(main, meta, ret, msrp, { ...noModel, model_factors: prevFactors }));
const none = fast(new Estimator(main, meta, ret, msrp, noModel));
const HEAVY = ["f-250", "silverado 2500hd", "3500"];
const NEW = ["patriot", "e-class", "x5", "flex", "accent", "fiesta", "golf"];
const groupOf = (m) => (HEAVY.includes(m) ? "heavy_duty_pickups" : NEW.includes(m) ? "newly_corrected" : "spread_only");

const cars = fs.readFileSync(here + "ninth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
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
const inside = (c, r) => c.price >= r.low && c.price <= r.high;
for (const c of cars) {
  const r = site.estimate(c.inputs, 0), ns = noSpread.estimate(c.inputs, 0), pv = previous.estimate(c.inputs, 0), o = none.estimate(c.inputs, 0);
  Object.assign(c, {
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dp: Math.log(pv.estimate / c.price),
    d0: Math.log(o.estimate / c.price),
    inRange: inside(c, r),
    inNoSpread: inside(c, ns),
    inPrev: inside(c, pv),
    inOld: inside(c, o),
    spread: tested[`${c.make}|${c.model}`]?.spread ?? 1,
    collector: !!r.collector,
    group: groupOf(c.model),
  });
}
const everyday = cars.filter((c) => !c.collector);

// the paste step and its range, as before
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
  if (!rows.length) return null;
  return {
    cars: rows.length,
    bias: r1(median(rows.map((c) => c.d))),
    median_miss: r1(median(rows.map((c) => Math.abs(c.d)))),
    median_miss_previous: r1(median(rows.map((c) => Math.abs(c.dp)))),
    median_miss_without: r1(median(rows.map((c) => Math.abs(c.d0)))),
    in_range: r1(rows.filter((c) => c.inRange).length / rows.length),
    in_range_no_spread: r1(rows.filter((c) => c.inNoSpread).length / rows.length),
    in_range_previous: r1(rows.filter((c) => c.inPrev).length / rows.length),
    in_range_without: r1(rows.filter((c) => c.inOld).length / rows.length),
  };
}
function pastedScore(rows) {
  const p = rows.filter((c) => c.pasted);
  return { cars: p.length, median_miss: p.length ? r1(median(p.map((c) => Math.abs(c.pasted.d)))) : null, in_range: p.length ? r1(p.filter((c) => c.pasted.inRange).length / p.length) : null };
}
function interval(rows) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 17;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [], gainPrev = [], gainNone = [], spreadDelta = [];
  for (let b = 0; b < 2000; b++) {
    const draw = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const s = score(draw);
    miss.push(s.median_miss), inR.push(s.in_range);
    gainPrev.push(Math.round((s.median_miss_previous - s.median_miss) * 10) / 10);
    gainNone.push(Math.round((s.median_miss_without - s.median_miss) * 10) / 10);
    spreadDelta.push(Math.round((s.in_range - s.in_range_no_spread) * 10) / 10);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return {
    median_miss: [q(miss, 0.05), q(miss, 0.95)],
    in_range: [q(inR, 0.05), q(inR, 0.95)],
    miss_lowered_vs_previous: [q(gainPrev, 0.05), q(gainPrev, 0.95)],
    miss_lowered_vs_none: [q(gainNone, 0.05), q(gainNone, 0.95)],
    in_range_added_by_spread: [q(spreadDelta, 0.05), q(spreadDelta, 0.95)],
  };
}
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(36), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " before", String(s.median_miss_previous).padStart(5), " none", String(s.median_miss_without).padStart(5), " in", s.in_range, "(no spread", s.in_range_no_spread + ")");
}

// rule (a): the refit, on the models it corrected
const refitRows = everyday.filter((c) => c.group !== "spread_only");
const refit = { ...score(refitRows), interval_90: interval(refitRows) };
const keepRefit = !(refit.interval_90.miss_lowered_vs_previous[1] < 0);
// rule (b): the spread, on models it widens by 10% or more
const wideRows = everyday.filter((c) => c.spread >= 1.1);
const wide = wideRows.length ? { ...score(wideRows), interval_90: interval(wideRows) } : null;
const keepSpread = !wide || Math.abs(wide.in_range - 80) <= Math.abs(wide.in_range_no_spread - 80);

// Added after collecting, not part of the plan: the E-Class search (2018-19) overlapped the eighth test's
// model years (2017-18), and two of its Charlottesville ads are the same ads as two in eighth_listings.csv,
// which the refit was fit on. The planned numbers above keep them as collected; this repeats rule (a)
// without ads identical (make, model, year, miles, price) to one in an earlier test's file.
const earlier = new Set(
  earlierFiles("ninth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "ninth_listings.csv"))
    .flatMap((f) => fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => { const [mk, md, y, , mi, pr] = l.split(","); return [mk, md, y, mi, pr].join("|"); })),
);
const fresh = refitRows.filter((c) => !earlier.has([c.make, c.model, c.inputs.year, c.inputs.odometer, c.price].join("|")));
const freshScore = { ...score(fresh), interval_90: interval(fresh) };

const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 20, 2026",
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.spread ? { factor: v.factor, spread: v.spread } : v.factor])),
  pages: new Set(cars.map((c) => c.page)).size,
  models: new Set(cars.map((c) => `${c.make} ${c.model}`)).size,
  collector_flagged: cars.length - everyday.length,
  factor_sd: market.factor_sd,
  pasted_band: band,
  result: { ...score(everyday), interval_90: interval(everyday) },
  by_group: Object.fromEntries(["heavy_duty_pickups", "newly_corrected", "spread_only"].map((g) => [g, score(everyday.filter((c) => c.group === g))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => c.model))].map((m) => [m, score(everyday.filter((c) => c.model === m))])),
  rule_refit: { ads: refit.cars, median_miss: refit.median_miss, median_miss_previous: refit.median_miss_previous, gain_interval_90: refit.interval_90.miss_lowered_vs_previous, keep: keepRefit },
  rule_spread: wide && { ads: wide.cars, in_range: wide.in_range, in_range_no_spread: wide.in_range_no_spread, added_interval_90: wide.interval_90.in_range_added_by_spread, keep: keepSpread },
  pasted: pastedScore(everyday),
  rule_refit_without_earlier_ads: { ads: freshScore.cars, left_out: refitRows.length - freshScore.cars, median_miss: freshScore.median_miss, median_miss_previous: freshScore.median_miss_previous, gain_interval_90: freshScore.interval_90.miss_lowered_vs_previous, note: "added after collecting: the same rule without ads identical to one in an earlier test's file" },
};
console.log(JSON.stringify({ ...out, model_factors_version: `(${Object.keys(out.model_factors_version).length} models)` }, null, 1));
if (process.argv.includes("--write")) {
  market.ninth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.ninth_check");
}
