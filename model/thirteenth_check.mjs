// Thirteenth fresh test, written down before any of its ads were collected (Dec 21, 2026, early morning).
//
// Why: the tenth to twelfth tests drew from the most common models, and every one they drew had a model
// correction by then. A model without one is priced by the 2021 model, the index, its brand group and body
// type, and its make's correction (market.make_factors). On the eleventh test, models priced without their
// own correction did worse with the make corrections than with none (14.9% against 11.9%), so it's worth
// knowing whether the make corrections still help the models that have nothing else. This test draws from
// the models that have no correction of their own. Also new since the twelfth test: the corrections refit
// with its ads (range sd for corrected models 0.06), and the paste step's pull (n0 = 5.1) and range
// (market.paste: the 10th and 90th percentiles of what was left after pasting on the tenth to twelfth
// tests' own estimates, -0.193 to 0.191, from -0.205 to 0.178, which had held 75% of the twelfth's ads).
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported as is.
// - The draw (run `node model/thirteenth_check.mjs --draw`; deterministic, seed 20261223): 15 model
//   families drawn without replacement, with probability proportional to their 2021 training listings,
//   from FRAME below: every family with 60 or more listings, sold as the same car in at least two
//   consecutive model years within 2015-2020, with no model correction on the site, leaving out commercial
//   vans and chassis cabs, MINI and the BMW and Mercedes families whose Autotrader headings name engines
//   rather than the model, and models Autotrader only lists under a longer name (C-Max, NX). A first model
//   year Y drawn uniformly as before, then 30 metros from METROS (none used by any earlier search), two per
//   model in draw order.
// - Collection and screens exactly as the twelfth.
// - Scored as before, plus: without the make corrections (for these models, the same as with neither);
//   the paste step as deployed, with the full pull, and with the twelfth's pull and range.
// - Rule 1, make corrections: on ads of models with no correction, the make corrections stay unless the 90%
//   interval of their gain in typical miss (without them minus with them) lies wholly below zero. If it
//   does, a model with no correction of its own is priced without its make's correction.
// - Rule 2, the pasted range: the new pull and range stay if the share of asking prices inside the pasted
//   range is at least as close to 80% as with the twelfth's pull and range. Otherwise those go back.
// - It's drawn from part of the market (the uncorrected models), as the eighth was, so it stays out of the
//   pooled headline and is reported on its own.
//
//   node model/thirteenth_check.mjs --draw     (prints the draw)
//   node model/thirteenth_check.mjs            (prints the scores)
//   node model/thirteenth_check.mjs --write    (also stores them in public/data/market.json as thirteenth_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";
import { earlierFiles } from "./test_order.mjs";
import { pastePull } from "../src/lib/paste.js";

// family: [training listings (merged spellings), first model year sold, last model year sold]
const FRAME = {
  "ford|f-350": [1360, 2015, 2021], "cadillac|srx": [298, 2015, 2016], "buick|lacrosse": [273, 2015, 2019], "subaru|wrx": [267],
  "dodge|dart": [261, 2015, 2016], "volkswagen|beetle": [216, 2015, 2019], "chevrolet|silverado 3500hd": [213], "mazda|mx-5 miata": [194],
  "toyota|yaris": [177], "nissan|leaf": [163], "lexus|gs 350": [159], "hyundai|genesis": [152, 2015, 2016], "lincoln|mkx": [151, 2015, 2018],
  "fiat|500": [150, 2015, 2019], "chevrolet|spark": [142], "kia|rio": [135], "cadillac|ats": [131, 2015, 2019], "lexus|gx 460": [126],
  "nissan|juke": [123, 2015, 2017], "volkswagen|cc": [118, 2015, 2017], "cadillac|xts": [106, 2015, 2019], "gmc|sierra 3500hd": [105],
  "buick|regal": [97, 2015, 2017], "audi|a5": [95], "chevrolet|volt": [87, 2015, 2019], "toyota|land cruiser": [85],
  "buick|verano": [84, 2015, 2017], "lincoln|mks": [61, 2015, 2016],
};
// none used by any earlier search
const METROS = [
  ["College Station", "tx", "77840"], ["Lafayette", "in", "47901"], ["St. Joseph", "mo", "64501"], ["Norman", "ok", "73069"], ["Santa Maria", "ca", "93454"],
  ["Jamestown", "ny", "14701"], ["New London", "ct", "06320"], ["Martinsburg", "wv", "25401"], ["Parkersburg", "wv", "26101"], ["Charleston", "wv", "25301"],
  ["Aiken", "sc", "29801"], ["Auburn", "al", "36830"], ["Hot Springs", "ar", "71901"], ["Elizabethtown", "ky", "42701"], ["Holland", "mi", "49423"],
  ["Odessa", "tx", "79761"], ["Enid", "ok", "73701"], ["Columbia", "mo", "65201"], ["Albany", "ga", "31701"], ["Winchester", "va", "22601"],
  ["Cumberland", "md", "21502"], ["Rochester", "mn", "55901"], ["Aberdeen", "sd", "57401"], ["Kokomo", "in", "46901"], ["Pocatello", "id", "83201"],
  ["Morgantown", "wv", "26505"], ["Meridian", "ms", "39301"], ["Owensboro", "ky", "42301"], ["Kearney", "ne", "68847"], ["Santa Rosa", "ca", "95401"],
  ["Fort Collins", "co", "80521"], ["Portsmouth", "nh", "03801"],
];
function draw() {
  let s = 20261223 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(FRAME).map(([k, [n, first = 2015, last = 2021]]) => ({ k, n, first, last }));
  const picks = [];
  while (picks.length < 15) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    const lo = Math.max(2015, p.first), hi = Math.min(2019, p.last - 1);
    picks.push({ key: p.k, year: lo + Math.floor(rand() * (hi - lo + 1)) });
  }
  const metros = [...METROS], chosen = [];
  while (chosen.length < 30) chosen.push(metros.splice(Math.floor(rand() * metros.length), 1)[0]);
  return picks.map((p, i) => ({ ...p, metros: [chosen[2 * i], chosen[2 * i + 1]] }));
}
if (process.argv.includes("--draw")) {
  for (const d of draw()) console.log(`${d.key.padEnd(28)} ${d.year}-${d.year + 1}   ${d.metros.map((m) => `${m[0]} ${m[1].toUpperCase()} ${m[2]}`).join(";  ")}`);
  process.exit(0);
}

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
  e.factors = () => [{ baseline: 0 }];
  e.whatIf = () => [];
  e.valueCurve = () => [];
  return e;
};
// what was deployed when this test ran (stored with its result, so it reproduces after later refits)
const stored = market.thirteenth_check;
const tested = stored?.model_factors_version ? Object.fromEntries(Object.entries(stored.model_factors_version).map(([k, v]) => [k, { ...v }])) : market.model_factors;
const testedMake = stored?.make_factors_version
  ? Object.fromEntries(Object.entries(stored.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const paste = stored?.paste_version ?? market.paste;
const oldPaste = stored?.previous_paste_version ?? market.twelfth_check.paste_version; // as the twelfth test ran
const { model_factors: _mdl, make_factors: _mk, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const site = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake, model_factors: tested }));
const noMake = fast(new Estimator(main, meta, ret, msrp, { ...base, model_factors: tested }));
const neither = fast(new Estimator(main, meta, ret, msrp, base));

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("thirteenth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "thirteenth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const all = fs.existsSync(here + "thirteenth_listings.csv")
  ? fs.readFileSync(here + "thirteenth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      return { make, model, trim, price: +price, city, inputs, page: `${make} ${model} · ${city}`, repeat: earlier.has([make, model, year, miles, price].join("|").toLowerCase()) };
    })
  : [];
const fresh = all.filter((c) => !c.repeat);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
const inside = (c, r) => c.price >= r.low && c.price <= r.high;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0), nm = noMake.estimate(c.inputs, 0), o = neither.estimate(c.inputs, 0);
  Object.assign(c, {
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dk: Math.log(nm.estimate / c.price),
    d0: Math.log(o.estimate / c.price),
    inRange: inside(c, r),
    inNoMake: inside(c, nm),
    halfWidth: Math.log(r.high / r.low) / 2,
    corrected: !!r.market?.model,
    makeFactor: r.market?.make?.factor ?? 1,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
// the paste step: as deployed, with the full pull, and with the twelfth's pull and range
const pull3 = pastePull(3, paste.n0), pullOld = pastePull(3, oldPaste.n0);
for (const p of new Set(everyday.map((c) => c.page))) {
  const pg = everyday.filter((c) => c.page === p);
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    const qs = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((q) => q > 0.4 && q < 2.5);
    if (qs.length < 3) return;
    const v = c.est * median(qs) ** pull3, vFull = c.est * median(qs), vOld = c.est * median(qs) ** pullOld;
    const within = (x, b) => c.price >= x * Math.exp(b.q10) && c.price <= x * Math.exp(b.q90);
    c.pasted = { d: Math.log(v / c.price), dFull: Math.log(vFull / c.price), dOld: Math.log(vOld / c.price), inRange: within(v, paste), inOld: within(vOld, oldPaste) };
  });
}
function score(rows) {
  if (!rows.length) return null;
  const share = (k) => r1(rows.filter((c) => c[k]).length / rows.length);
  return {
    cars: rows.length,
    bias: r1(median(rows.map((c) => c.d))),
    median_miss: r1(median(rows.map((c) => Math.abs(c.d)))),
    median_miss_no_make: r1(median(rows.map((c) => Math.abs(c.dk)))),
    median_miss_neither: r1(median(rows.map((c) => Math.abs(c.d0)))),
    in_range: share("inRange"),
    in_range_no_make: share("inNoMake"),
    mean_half_width: r1(rows.reduce((a, c) => a + c.halfWidth, 0) / rows.length),
  };
}
function pastedScore(rows) {
  const p = rows.filter((c) => c.pasted);
  if (!p.length) return { cars: 0 };
  return {
    cars: p.length,
    median_miss: r1(median(p.map((c) => Math.abs(c.pasted.d)))),
    median_miss_full_pull: r1(median(p.map((c) => Math.abs(c.pasted.dFull)))),
    median_miss_twelfth_pull: r1(median(p.map((c) => Math.abs(c.pasted.dOld)))),
    median_miss_before: r1(median(p.map((c) => Math.abs(c.d)))),
    in_range: r1(p.filter((c) => c.pasted.inRange).length / p.length),
    in_range_twelfth: r1(p.filter((c) => c.pasted.inOld).length / p.length),
  };
}
function interval(rows) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 23;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [], gainMake = [], gainPaste = [], inP = [], inPO = [];
  for (let b = 0; b < 2000; b++) {
    const rs = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const s = score(rs), ps = pastedScore(rs);
    miss.push(s.median_miss), inR.push(s.in_range);
    gainMake.push(Math.round((s.median_miss_no_make - s.median_miss) * 10) / 10);
    if (ps.cars) gainPaste.push(Math.round((ps.median_miss_before - ps.median_miss) * 10) / 10), inP.push(ps.in_range), inPO.push(ps.in_range_twelfth);
  }
  const q = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))] : null);
  const iv = (a) => [q(a, 0.05), q(a, 0.95)];
  return { median_miss: iv(miss), in_range: iv(inR), miss_lowered_by_make: iv(gainMake), miss_lowered_by_pasting: iv(gainPaste), paste_in_range: iv(inP), paste_in_range_twelfth: iv(inPO) };
}
if (!everyday.length) {
  console.log("no ads yet: collect model/thirteenth_listings.csv first (see the plan above)");
  process.exit(0);
}
for (const p of new Set(everyday.map((c) => c.page))) {
  const rs = everyday.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(40), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " no make", String(s.median_miss_no_make).padStart(5), " in", s.in_range);
}
const plain = everyday.filter((c) => !c.corrected), ns = score(plain), ni = plain.length ? interval(plain) : null;
const all_ = { ...score(everyday), interval_90: interval(everyday) }, ps = pastedScore(everyday);
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.range_sd != null ? { factor: v.factor, range_sd: v.range_sd } : { factor: v.factor }])),
  make_factors_version: Object.fromEntries(Object.entries(testedMake || {}).map(([k, v]) => [k, v.factor])),
  paste_version: { n0: paste.n0, q10: paste.q10, q90: paste.q90 },
  previous_paste_version: { n0: oldPaste.n0, q10: oldPaste.q10, q90: oldPaste.q90 },
  pages: new Set(everyday.map((c) => c.page)).size,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  corrected_ads: everyday.length - plain.length,
  result: all_,
  rule_make: ns && { ads: ns.cars, median_miss: ns.median_miss, median_miss_no_make: ns.median_miss_no_make, interval_90_gain: ni.miss_lowered_by_make, make_stays: !(ni.miss_lowered_by_make[1] < 0) },
  rule_paste: ps.cars
    ? {
        ads: ps.cars,
        in_range: ps.in_range,
        in_range_twelfth: ps.in_range_twelfth,
        interval_90: { in_range: all_.interval_90.paste_in_range, in_range_twelfth: all_.interval_90.paste_in_range_twelfth },
        new_stays: Math.abs(ps.in_range - 80) <= Math.abs(ps.in_range_twelfth - 80),
      }
    : null,
  by_make_factor: { raised: score(plain.filter((c) => c.makeFactor > 1.005)), lowered: score(plain.filter((c) => c.makeFactor < 0.995)), none: score(plain.filter((c) => Math.abs(c.makeFactor - 1) <= 0.005)) },
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: ps,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.thirteenth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.thirteenth_check");
}
