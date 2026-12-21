// Sixteenth fresh test, written down before any of its ads were collected (Dec 21, 2026, morning).
//
// Why: the fifteenth test, the first of older cars, found our estimates about 12% under today's dealer asks
// for 2008-2013 cars, and by its planned rule model years before 2015 got an age factor of 1.13
// (market.age_factor). That factor was fit on those 66 ads, so they can't test it. This test does, on a new
// random draw of older cars, and reaches further: 2006-07 and 2013-14 model years, which the fifteenth
// didn't cover but the factor applies to.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported as is.
// - The draw (run `node model/sixteenth_check.mjs --draw`; deterministic, seed 20261226): 20 families from
//   OLD_FRAME (the earlier FRAME with the years each family was sold in 2006-2014), weighted by 2021
//   listings, each with one two-year window, 2006-07, 2008-09, 2010-11 or 2013-14, among those it was sold
//   in and not sharing a model year with the fifteenth test's pick for that family; and 40 metros from
//   METROS (none used by any earlier search), two per family.
// - Collection and screens exactly as the twelfth and fifteenth: Autotrader, used, within 100 miles, the
//   heading must be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped,
//   collector cars set aside.
// - Scored with the site as deployed (the fourteenth test's corrections, the age factor, n0 = 5.2, the
//   fixed pasted range), against the same without the age factor.
// - Rule 1, the age factor: it stays unless the 90% interval of its gain in typical miss (miss without it
//   minus with it) lies wholly below zero. If it stays, it is refit on the fifteenth's and this test's ads
//   together, exp(-median lean without the factor), and the next older-car test checks that.
// - Rule 2, range (with rule 1's outcome applied): as the fifteenth's rule 3. If the share inside the range
//   is under 80% and its 90% interval lies wholly below 80%, pre-2015 model years get an extra sd at the
//   smallest 0.01 step that puts 80% of these ads inside; a range holding more than 80% is reported only.
// - Reported, not ruled on: the model corrections on older years, each window on its own, and the paste
//   step.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs), priced and
//   pasted as deployed.
//
//   node model/sixteenth_check.mjs --draw     (prints the draw)
//   node model/sixteenth_check.mjs            (prints the scores)
//   node model/sixteenth_check.mjs --write    (also stores them in public/data/market.json as sixteenth_check)
//   node model/sixteenth_check.mjs --apply    (carries out rule 1's refit, if the factor stays, and rule 2's
//                                              extra sd; run once, Dec 21, after the result was reported)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";
import { earlierFiles } from "./test_order.mjs";
import { pastePull, pastedRange } from "../src/lib/paste.js";

// family: [training listings (merged), first model year sold, last model year sold]
const FRAME = {
  "ford|f-150": [3575], "chevrolet|silverado 1500": [3298], "ram|1500": [1568], "toyota|camry": [1866], "honda|accord": [1483],
  "honda|civic": [1901], "ford|escape": [1223], "nissan|altima": [1200], "jeep|wrangler": [1709], "toyota|tacoma": [1146],
  "jeep|grand cherokee": [1086], "toyota|corolla": [1268], "ford|explorer": [1043], "honda|cr-v": [977], "ford|focus": [1185, 2015, 2018],
  "ford|mustang": [870], "chevrolet|equinox": [1080], "ford|fusion": [1159, 2015, 2020], "ram|2500": [816], "toyota|rav4": [814],
  "subaru|outback": [789], "chevrolet|impala": [782, 2015, 2020], "hyundai|sonata": [780], "toyota|prius": [752], "honda|odyssey": [751],
  "chevrolet|tahoe": [742], "chevrolet|malibu": [727], "volkswagen|jetta": [721], "subaru|forester": [701], "dodge|grand caravan": [683, 2015, 2020],
  "gmc|sierra 1500": [1224], "hyundai|elantra": [666], "toyota|tundra": [649], "chevrolet|cruze": [644, 2015, 2019], "nissan|sentra": [640],
  "ford|edge": [607], "nissan|rogue": [588], "chevrolet|silverado 2500hd": [578], "kia|soul": [559], "toyota|highlander": [554],
  "ford|f-250": [1345], "honda|pilot": [543], "chevrolet|corvette": [537], "dodge|charger": [526], "toyota|sienna": [526],
  "toyota|4runner": [515], "jeep|cherokee": [491], "subaru|impreza": [471], "chevrolet|suburban": [451], "chevrolet|camaro": [448],
  "ford|expedition": [427], "chrysler|town country": [623, 2015, 2016], "chevrolet|traverse": [414], "gmc|acadia": [408], "volkswagen|passat": [405],
  "acura|mdx": [403], "mercedes-benz|c-class": [403], "ford|ranger": [399, 2019, 2020], "hyundai|santa fe": [387], "ford|taurus": [382, 2015, 2019],
  "gmc|yukon": [374], "kia|optima": [372, 2015, 2020], "ford|f-350": [572], "ram|3500": [368], "audi|a4": [367],
  "subaru|legacy": [363], "gmc|terrain": [359], "bmw|3 series": [682], "bmw|x5": [351], "nissan|murano": [345],
  "chrysler|200": [342, 2015, 2017], "nissan|versa": [336], "kia|sorento": [322], "cadillac|escalade": [318], "nissan|maxima": [318],
  "nissan|frontier": [316], "jeep|patriot": [315, 2015, 2017], "nissan|pathfinder": [313], "chevrolet|colorado": [305], "gmc|sierra 2500hd": [305],
  "dodge|journey": [303, 2015, 2020], "buick|enclave": [299], "dodge|challenger": [295], "jeep|compass": [291], "dodge|durango": [286],
  "mazda|mazda3": [490], "chrysler|300": [273], "hyundai|tucson": [270], "mercedes-benz|e-class": [267], "cadillac|cts": [256, 2015, 2019],
  "lexus|rx 350": [256], "bmw|x3": [250], "cadillac|srx": [247, 2015, 2016], "honda|fit": [245, 2015, 2020], "toyota|avalon": [242],
  "volkswagen|tiguan": [241], "kia|forte": [238], "buick|lacrosse": [214, 2015, 2019], "lexus|es 350": [212], "ford|fiesta": [211, 2015, 2019],
  "audi|q5": [207], "hyundai|accent": [205], "nissan|titan": [204], "kia|sportage": [203],
};
// model years each family was sold in, within 2006-2014 (Ram as its own make from 2011, the Cherokee back
// for 2014, no Colorado for 2013-14, no Ranger after 2011)
const OLD_YEARS = {
  "ram|1500": [2011, 2014], "ram|2500": [2011, 2014], "ram|3500": [2011, 2014], "chrysler|200": [2011, 2014], "chevrolet|cruze": [2011, 2014],
  "ford|fiesta": [2011, 2014], "chevrolet|camaro": [2010, 2014], "kia|soul": [2010, 2014], "gmc|terrain": [2010, 2014], "kia|forte": [2010, 2014],
  "volkswagen|tiguan": [2009, 2014], "audi|q5": [2009, 2014], "chevrolet|traverse": [2009, 2014], "dodge|journey": [2009, 2014],
  "ford|ranger": [2006, 2011], "chevrolet|colorado": [2006, 2012], "nissan|rogue": [2008, 2014], "ford|edge": [2007, 2014],
  "lexus|rx 350": [2007, 2014], "lexus|es 350": [2007, 2014], "gmc|acadia": [2007, 2014], "buick|enclave": [2008, 2014],
  "jeep|patriot": [2007, 2014], "jeep|compass": [2007, 2014], "nissan|versa": [2007, 2014], "dodge|challenger": [2008, 2014],
  "honda|fit": [2007, 2014], "jeep|cherokee": [2014, 2014],
};
const OLD_FRAME = Object.fromEntries(Object.entries(FRAME).map(([k, [n]]) => [k, [n, OLD_YEARS[k]?.[0] ?? 2006, OLD_YEARS[k]?.[1] ?? 2014]]));
// the fifteenth test's picks: a family drawn again can't share a model year with them
const FIFTEENTH = {
  "toyota|sienna": 2012, "gmc|acadia": 2008, "kia|soul": 2010, "honda|civic": 2008, "jeep|wrangler": 2010, "subaru|impreza": 2008, "chrysler|200": 2012,
  "chevrolet|equinox": 2012, "chevrolet|colorado": 2012, "ford|f-150": 2012, "chevrolet|silverado 1500": 2012, "chevrolet|malibu": 2012, "ram|1500": 2010,
  "cadillac|srx": 2012, "toyota|camry": 2008,
};
// none used by any earlier search
const METROS = [
  ["Natchez", "ms", "39120"], ["Ruston", "la", "71270"], ["Houma", "la", "70360"], ["Del Rio", "tx", "78840"], ["Big Spring", "tx", "79720"],
  ["Altus", "ok", "73521"], ["Bartlesville", "ok", "74003"], ["Emporia", "ks", "66801"], ["Dodge City", "ks", "67801"], ["Scottsbluff", "ne", "69361"],
  ["Mitchell", "sd", "57301"], ["Minot", "nd", "58701"], ["Bemidji", "mn", "56601"], ["Ottumwa", "ia", "52501"], ["Kirksville", "mo", "63501"],
  ["Poplar Bluff", "mo", "63901"], ["Russellville", "ar", "72801"], ["Paris", "tx", "75460"], ["Tullahoma", "tn", "37388"], ["Somerset", "ky", "42501"],
  ["Bluefield", "wv", "24701"], ["Staunton", "va", "24401"], ["New Bern", "nc", "28560"], ["Waycross", "ga", "31501"], ["Lake City", "fl", "32055"],
  ["Enterprise", "al", "36330"], ["Vernal", "ut", "84078"], ["Rock Springs", "wy", "82901"], ["Butte", "mt", "59701"], ["Pendleton", "or", "97801"],
  ["Ellensburg", "wa", "98926"], ["Ukiah", "ca", "95482"], ["Show Low", "az", "85901"], ["Clovis", "nm", "88101"], ["Durango", "co", "81301"],
  ["Effingham", "il", "62401"], ["Logansport", "in", "46947"], ["Alpena", "mi", "49707"], ["Oil City", "pa", "16301"], ["Waterville", "me", "04901"],
];
function draw() {
  let s = 20261226 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(OLD_FRAME).map(([k, [n, first, last]]) => ({ k, n, first, last }));
  const picks = [];
  while (picks.length < 20) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    // the two-year windows with at least one model year the family was sold in
    const years = [2006, 2008, 2010, 2013].filter((y) => y + 1 >= p.first && y <= p.last && !(FIFTEENTH[p.k] != null && y <= FIFTEENTH[p.k] + 1 && y + 1 >= FIFTEENTH[p.k]));
    if (!years.length) continue; // every window overlaps the fifteenth's: draw another family
    picks.push({ key: p.k, year: years[Math.floor(rand() * years.length)] });
  }
  const metros = [...METROS], chosen = [];
  while (chosen.length < 40) chosen.push(metros.splice(Math.floor(rand() * metros.length), 1)[0]);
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
const stored = market.sixteenth_check;
const tested = stored?.model_factors_version ? Object.fromEntries(Object.entries(stored.model_factors_version).map(([k, v]) => [k, { ...v }])) : market.model_factors;
const testedMake = stored?.make_factors_version
  ? Object.fromEntries(Object.entries(stored.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const paste = stored?.paste_version ?? market.paste;
const factorSd = stored?.factor_sd_version ?? market.factor_sd;
const ageTested = stored?.age_factor_version ?? market.age_factor;
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const engineWith = (model_factors, extraSd = 0, age = true) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      factor_sd: Math.hypot(factorSd, extraSd),
      make_factors: testedMake,
      ...(age && ageTested ? { age_factor: ageTested } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v, ...(v.range_sd != null ? { range_sd: Math.hypot(v.range_sd, extraSd) } : {}) }])) } : {}),
    })
  );
const site = engineWith(tested), noAge = engineWith(tested, 0, false), noModel = engineWith(null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("sixteenth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "sixteenth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const readAds = (f) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      return { make, model, trim, year: +year, price: +price, city, inputs, page: `${make} ${model} · ${city}`, repeat: earlier.has([make, model, year, miles, price].join("|").toLowerCase()) };
    });
const all = fs.existsSync(here + "sixteenth_listings.csv") ? readAds("sixteenth_listings.csv") : [];
const fresh = all.filter((c) => !c.repeat);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0), na = noAge.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0);
  Object.assign(c, {
    r, na,
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dn: Math.log(na.estimate / c.price),
    dm: Math.log(nm.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    inNoAge: c.price >= na.low && c.price <= na.high,
    half: Math.log(r.high / r.low) / 2,
    corrected: !!r.market?.model,
    aged: !!r.market?.age,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
if (!everyday.length) {
  console.log("no ads yet: collect model/sixteenth_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 26;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => r1(median(rows.map((c) => Math.abs(c[k]))));
const share = (rows, k) => r1(rows.filter((c) => c[k]).length / rows.length);

// Rule 1: the age factor
const gain = (rows) => (rows.length ? Math.round((missOf(rows, "dn") - missOf(rows)) * 10) / 10 : null);
const aged = everyday.filter((c) => c.aged);
const rule1 = { ads: aged.length, pages: pagesOf(aged).length, median_miss: missOf(aged), median_miss_without: missOf(aged, "dn"), median_lean: r3(median(aged.map((c) => c.d))), median_lean_without: r3(median(aged.map((c) => c.dn))), interval_90_gain: boot(aged, gain) };
rule1.age_factor_stays = !(rule1.interval_90_gain[1] < 0);
if (rule1.age_factor_stays) {
  // refit on the fifteenth's ads and these together: each priced as deployed without the factor
  const old = fs.existsSync(here + "fifteenth_listings.csv") ? readAds("fifteenth_listings.csv").filter((c) => !collectorCheck(c.make, c.model, c.trim || "")) : [];
  const both = [...old.map((c) => Math.log(noAge.estimate(c.inputs, 0).estimate / c.price)), ...aged.map((c) => c.dn)];
  rule1.refit = { ads: both.length, median_lean_without: r3(median(both)), factor: r3(Math.exp(-median(both))) };
}
// rule 1's outcome applied
const after1 = (c) => (rule1.age_factor_stays ? c.r : c.na);

// Rule 2: the range on older cars, with rule 1 applied
for (const c of everyday) {
  const r = after1(c);
  c.in2 = c.price >= r.low && c.price <= r.high;
}
const rule2 = { ads: everyday.length, in_range: share(everyday, "in2"), interval_90: boot(everyday, (rs) => share(rs, "in2")) };
rule2.widen = rule2.in_range < 80 && rule2.interval_90[1] < 80;
if (rule2.widen) {
  rule2.grid = [];
  for (let i = 1; i <= 60; i++) {
    const x = i / 100, eng = engineWith(tested, x, rule1.age_factor_stays);
    const inside = everyday.filter((c) => {
      const r = eng.estimate(c.inputs, 0);
      return c.price >= r.low && c.price <= r.high;
    }).length;
    rule2.grid.push({ extra_sd: x, in_range: r1(inside / everyday.length) });
    if (inside / everyday.length >= 0.8) {
      rule2.extra_sd = x;
      break;
    }
  }
}

// the paste step as deployed (partial pull, the fixed pasted range), reported only
const pull3 = pastePull(3, paste.n0);
for (const p of new Set(everyday.map((c) => c.page))) {
  const pg = everyday.filter((c) => c.page === p);
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    const qs = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((q) => q > 0.4 && q < 2.5);
    if (qs.length < 3) return;
    const v = c.est * median(qs) ** pull3;
    const [a, b2] = pastedRange(v, paste, c.half);
    c.pasted = { d: Math.log(v / c.price), dFull: Math.log((c.est * median(qs)) / c.price), inRange: c.price >= a && c.price <= b2 };
  });
}
const pastedRows = everyday.filter((c) => c.pasted);
const pastedScore = pastedRows.length
  ? {
      cars: pastedRows.length,
      median_miss: r1(median(pastedRows.map((c) => Math.abs(c.pasted.d)))),
      median_miss_full_pull: r1(median(pastedRows.map((c) => Math.abs(c.pasted.dFull)))),
      median_miss_before: missOf(pastedRows),
      in_range: r1(pastedRows.filter((c) => c.pasted.inRange).length / pastedRows.length),
    }
  : { cars: 0 };
const score = (rows) =>
  rows.length
    ? { cars: rows.length, bias: r1(median(rows.map((c) => c.d))), bias_without_age: r1(median(rows.map((c) => c.dn))), median_miss: missOf(rows), median_miss_without_age: missOf(rows, "dn"), median_miss_no_model: missOf(rows, "dm"), in_range: share(rows, "inRange"), in_range_without_age: share(rows, "inNoAge"), mean_half_width: r1(rows.reduce((a, c) => a + c.half, 0) / rows.length) }
    : null;
for (const p of pagesOf(everyday)) {
  const s = score(p);
  console.log(p[0].page.padEnd(42), String(p.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.range_sd != null ? { factor: v.factor, range_sd: v.range_sd } : { factor: v.factor }])),
  make_factors_version: Object.fromEntries(Object.entries(testedMake || {}).map(([k, v]) => [k, v.factor])),
  paste_version: { n0: paste.n0, q10: paste.q10, q90: paste.q90 },
  age_factor_version: ageTested,
  factor_sd_version: factorSd,
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: { ...score(everyday), interval_90: { median_miss: boot(everyday, (rs) => missOf(rs)), in_range: boot(everyday, (rs) => share(rs, "inRange")) } },
  rule_age_factor: rule1,
  rule_range: rule2,
  by_group: { model_corrected: score(everyday.filter((c) => c.corrected)), not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_years: Object.fromEntries(["2006-07", "2008-09", "2010-11", "2013-14"].map((k) => [k, score(everyday.filter((c) => c.year >= +k.slice(0, 4) && c.year <= +k.slice(0, 4) + 1))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.sixteenth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.sixteenth_check");
}
if (process.argv.includes("--apply")) {
  if (!rule1.age_factor_stays) delete market.age_factor;
  else
    market.age_factor = {
      before: ageTested.before,
      factor: rule1.refit.factor,
      viewed: "Dec 2026",
      from: "refit on the fifteenth and sixteenth fresh tests (model/sixteenth_check.mjs, rule 1)",
      ads: rule1.refit.ads,
      pages: (market.fifteenth_check?.pages ?? 0) + out.pages,
      median_lean: rule1.refit.median_lean_without,
      previous: ageTested.factor,
    };
  // rule 2: the extra sd for older model years (estimator.js adds it in quadrature to each car's sd)
  if (rule1.age_factor_stays && rule2.widen && rule2.extra_sd) market.age_factor.extra_sd = rule2.extra_sd;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("market.age_factor:", JSON.stringify(market.age_factor ?? null));
}
