// Thirty-sixth fresh test, written down before any of its ads were collected (Dec 21, 2026, evening).
//
// Why: the model corrections were refit with the thirty-fourth test's ads and the thirty-fifth's 2015-18 ads
// (model/model_calibrate.mjs), and the ranges were rebalanced. Leaving each page out of its model's
// correction, the 0.01 sd for corrected models with the 0.11 extra sd for 2020-21 (market.recent_range) held
// 77-79% of 2015-19 asks but 87.7% of 2020-21 ones, and the latest tests sat at 77.6-78% inside. Now the sd is
// set on 2015-19 ads alone (0.06, 80.5% of 2,535 ads) and the 2020-21 extra sd after it the same way (0, 81.4%
// of 888 ads): 2015-19 ranges a little wider, 2020-21 ones narrower. Both rest on ads they were set on. This
// is a random draw of 2015-19 and 2020-21 cars to check them.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is.
// - The draw (run `node model/thirtysixth_check.mjs --draw`; deterministic, seed 20261246): 12 families from
//   FRAME weighted by 2021 listings, each in a two-year window starting 2015-2018, then 12 other families in
//   2020-21, each kept off any model year within one of an earlier random draw's pick for that family (the
//   tenth to fourteenth, twenty-seventh to thirtieth, thirty-fourth and thirty-fifth tests); and 48 metros from
//   METROS (none used or listed by any earlier search, drawn from a US zip code table by
//   /home/claude/model3/metros36.py, at least 100 miles apart, each with 40 or more zip codes within 30
//   miles), two per family.
// - Collection and screens exactly as the thirty-fifth.
// - Scored with the site as deployed, against the corrections and ranges the thirty-fourth and thirty-fifth
//   tests ran with (model_calibration.after_thirtyfourth: range sd 0.01, 2020-21 extra sd 0.11) and against no
//   model corrections.
// - Rule 1, the refit: it stays unless the 90% interval of its gain in typical miss over those corrections, on
//   ads of models with a correction in either, lies wholly below zero; then they come back with their ranges.
// - Rule 2, the 2015-19 range (sd 0.06), only if the refit stays: if the 90% interval of the share of asks
//   inside, on 2015-19 ads of corrected models, lies wholly below 80%, the sd goes up to the smallest 0.01 step
//   that puts 80% of those ads inside. Only up.
// - Rule 3, the 2020-21 range (extra sd 0), only if the refit stays: if the 90% interval of the share inside on
//   2020-21 ads lies wholly below 80%, the extra sd goes up to the smallest 0.01 step (at most 0.11, where it
//   was) that puts 80% of those ads inside, with rule 2's sd. Only up.
// - Reported, not ruled on: the shares inside with the old ranges, the lean, each year, each model, the paste
//   step.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/thirtysixth_check.mjs --draw     (prints the draw)
//   node model/thirtysixth_check.mjs            (prints the scores)
//   node model/thirtysixth_check.mjs --write    (also stores them in public/data/market.json as thirtysixth_check)
//   node model/thirtysixth_check.mjs --apply    (carries out rules 1-3; run once, after the result was reported)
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

// earlier random draws of 2015-21 cars (the tenth to fourteenth, twenty-seventh to thirtieth, thirty-fourth and thirty-fifth tests): first model year of each window
const EARLIER = {"jeep|wrangler": [2019, 2015, 2017], "ram|2500": [2017, 2020, 2015], "honda|accord": [2016, 2018, 2020], "kia|optima": [2016, 2019], "ford|mustang": [2016, 2020], "ford|explorer": [2017, 2015, 2019], "gmc|acadia": [2019, 2017], "toyota|tundra": [2016, 2020], "kia|soul": [2017, 2015, 2019], "honda|cr-v": [2016, 2019], "ford|f-150": [2016, 2018, 2020], "toyota|rav4": [2019, 2016], "gmc|sierra 1500": [2019, 2017, 2015], "audi|q5": [2019], "volkswagen|jetta": [2015, 2020], "chevrolet|silverado 2500hd": [2018, 2015, 2020], "toyota|highlander": [2019, 2016], "chevrolet|silverado 1500": [2017, 2019, 2015], "chevrolet|impala": [2015, 2017, 2020], "toyota|prius": [2018, 2016, 2020], "ford|focus": [2016], "subaru|outback": [2015, 2018], "audi|a4": [2018], "ram|3500": [2017, 2020], "ford|expedition": [2019, 2016], "honda|odyssey": [2019, 2016], "hyundai|elantra": [2018], "dodge|challenger": [2019, 2017], "jeep|cherokee": [2018, 2015, 2020], "chevrolet|cruze": [2017, 2015], "ford|f-250": [2018, 2020, 2015], "jeep|grand cherokee": [2016, 2018], "volkswagen|passat": [2017, 2020], "nissan|rogue": [2018], "chevrolet|tahoe": [2016, 2018], "ram|1500": [2019, 2016], "ford|f-350": [2019], "cadillac|srx": [2015], "lexus|gs 350": [2018], "volkswagen|cc": [2015], "nissan|leaf": [2015], "toyota|yaris": [2017], "buick|verano": [2015], "subaru|wrx": [2015], "buick|lacrosse": [2016, 2018], "cadillac|ats": [2018], "volkswagen|beetle": [2018], "cadillac|xts": [2017], "lincoln|mkx": [2015], "chevrolet|silverado 3500hd": [2017], "nissan|juke": [2015], "bmw|x3": [2018, 2020], "dodge|grand caravan": [2015, 2020], "toyota|camry": [2019, 2017, 2015], "kia|sportage": [2017, 2020], "honda|pilot": [2017, 2020], "acura|mdx": [2015, 2020], "ford|fusion": [2015, 2018], "kia|sorento": [2018, 2016], "dodge|journey": [2017, 2019], "nissan|murano": [2020], "ford|edge": [2018, 2015], "honda|fit": [2016], "nissan|maxima": [2020], "ford|escape": [2016, 2020], "mercedes-benz|c-class": [2017, 2020], "toyota|corolla": [2016, 2020], "ford|fiesta": [2016], "chevrolet|colorado": [2020], "nissan|titan": [2020], "lexus|rx 350": [2020], "hyundai|sonata": [2016, 2020], "toyota|tacoma": [2018], "hyundai|accent": [2017, 2015], "jeep|patriot": [2015], "chevrolet|corvette": [2017, 2020], "nissan|altima": [2019], "chevrolet|malibu": [2017, 2020], "ford|ranger": [2019], "honda|civic": [2018], "jeep|compass": [2020], "mazda|mazda3": [2020, 2015], "buick|enclave": [2020], "chevrolet|camaro": [2020], "subaru|impreza": [2020], "chrysler|300": [2020], "dodge|charger": [2020, 2015], "toyota|sienna": [2020], "gmc|sierra 2500hd": [2020], "bmw|x5": [2020], "chevrolet|traverse": [2020], "chevrolet|equinox": [2020, 2016], "kia|forte": [2020], "nissan|sentra": [2020], "hyundai|santa fe": [2020], "subaru|forester": [2020, 2017], "toyota|avalon": [2020], "dodge|durango": [2020], "subaru|legacy": [2020], "nissan|frontier": [2020], "gmc|terrain": [2020, 2015], "nissan|versa": [2020], "mercedes-benz|e-class": [2020], "nissan|pathfinder": [2020], "toyota|4runner": [2015], "ford|taurus": [2018], "bmw|3 series": [2020], "hyundai|tucson": [2017], "chrysler|town country": [2015], "gmc|yukon": [2015]};
// none used or listed by any earlier search (model3/metros36.py)
const METROS = [
  ["Missouri City", "tx", "77489"], ["Atco", "nj", "08004"], ["Du Bois", "pa", "15801"], ["Beaverton", "or", "97008"], ["Pompano Beach", "fl", "33060"],
  ["Crooksville", "oh", "43731"], ["Huntington Woods", "mi", "48070"], ["Dansville", "ny", "14437"], ["Robertsdale", "al", "36567"], ["Kane", "il", "62054"],
  ["Greenbank", "wa", "98253"], ["Boons Camp", "ky", "41204"], ["Long Beach", "ca", "90813"], ["Thurman", "ia", "51654"], ["Cascade", "wi", "53011"],
  ["Coventry", "ri", "02816"], ["Brecksville", "oh", "44141"], ["Sturkie", "ar", "72578"], ["Commack", "ny", "11725"], ["Marble Rock", "ia", "50653"],
  ["Mount Blanchard", "oh", "45867"], ["Scottville", "nc", "28672"], ["Otego", "ny", "13825"], ["Dolphin", "va", "23843"], ["Oak Park", "il", "60301"],
  ["Cambridgeport", "vt", "05141"], ["Bladensburg", "md", "20710"], ["Unionville", "in", "47468"], ["Ringtown", "pa", "17967"], ["Saint Paul", "mn", "55101"],
  ["Cape Coral", "fl", "33990"], ["Foster", "ky", "41043"], ["Rossville", "tn", "38066"], ["Saint Augustine", "fl", "32092"], ["Dieterich", "il", "62424"],
  ["Okarche", "ok", "73762"], ["Sparland", "il", "61565"], ["Glidden", "ia", "51443"], ["Sachse", "tx", "75048"], ["Plaquemine", "la", "70764"],
  ["Tallassee", "tn", "37878"], ["Exeter", "me", "04435"], ["Daly City", "ca", "94015"], ["Gallatin", "tn", "37066"], ["Henrietta", "mo", "64036"],
  ["Woodville", "al", "35776"], ["Monument", "co", "80132"], ["East Charleston", "vt", "05833"],
];
function draw() {
  let s = 20261246 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const frame = Object.fromEntries(Object.entries(FRAME).map(([k, [n, first = 2015, last = 2021]]) => [k, [n, first, last]]));
  const picks = [];
  const pick = (n, starts) => {
    const left = Object.entries(frame).filter(([k]) => !picks.some((p) => p.key === k)).map(([k, [w, first, last]]) => ({ k, n: w, first, last }));
    let got = 0;
    while (got < n && left.length) {
      const tot = left.reduce((a, x) => a + x.n, 0);
      let u = rand() * tot, i = 0;
      while (u >= left[i].n) u -= left[i++].n;
      const [p] = left.splice(i, 1);
      const ys = starts.filter((y) => y >= p.first && y + 1 <= p.last && !(EARLIER[p.k] || []).some((e) => Math.abs(y - e) <= 1));
      if (!ys.length) continue; // every window overlaps an earlier draw's: draw another family
      picks.push({ key: p.k, year: ys[Math.floor(rand() * ys.length)] });
      got++;
    }
  };
  pick(12, [2015, 2016, 2017, 2018]);
  pick(12, [2020]);
  const metros = [...METROS], chosen = [];
  while (chosen.length < 48) chosen.push(metros.splice(Math.floor(rand() * metros.length), 1)[0]);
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
const stored = market.thirtysixth_check;
const tested = stored?.model_factors_version ? Object.fromEntries(Object.entries(stored.model_factors_version).map(([k, v]) => [k, { ...v }])) : market.model_factors;
const testedMake = stored?.make_factors_version
  ? Object.fromEntries(Object.entries(stored.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const paste = stored?.paste_version ?? market.paste;
const factorSd = stored?.factor_sd_version ?? market.factor_sd;
const ageTested = stored?.age_factor_version ?? market.age_factor;
const rebornTested = stored?.reborn_version ?? market.reborn;
const newTested = stored?.new_factor_version ?? market.new_factor ?? null;
const newerTested = stored?.newer_version ?? market.newer ?? null;
const recentTested = stored ? stored.recent_range_version ?? null : market.recent_range ?? null;
const mileageTested = stored ? stored.mileage_factor_version ?? null : market.mileage_factor ?? null;
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _rr, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const engineWith = (model_factors, recent = recentTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      recent_range: recent,
      mileage_factor: mileageTested,
      factor_sd: factorSd,
      make_factors: testedMake,
      reborn: rebornTested,
      new_factor: newTested,
      newer: newerTested,
      ...(ageTested ? { age_factor: ageTested } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v }])) } : {}),
    })
  );
// the corrections and ranges the thirty-fourth and thirty-fifth tests ran with (range sd 0.01, 2020-21 extra sd 0.11)
const beforeVersion = stored?.before_version ?? Object.fromEntries(Object.entries(market.model_calibration.after_thirtyfourth.factors).map(([k, f]) => [k, { factor: f, range_sd: market.model_calibration.after_thirtyfourth.range_sd ?? 0.01 }]));
const beforeRecent = stored ? stored.before_recent_version ?? null : market.recent_range?.previous_extra_sd != null ? { from: market.recent_range.from, until: market.recent_range.until, extra_sd: market.recent_range.previous_extra_sd } : null;
const site = engineWith(tested), noModel = engineWith(null), before = engineWith(beforeVersion, beforeRecent);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("thirtysixth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "thirtysixth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const load = (f) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      return { make, model, trim, year: +year, price: +price, city, inputs, page: `${make} ${model} · ${city}`, key: [make, model, year, miles, price].join("|").toLowerCase() };
  });
const all = fs.existsSync(here + "thirtysixth_listings.csv") ? load("thirtysixth_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
const fresh = all.filter((c) => !c.repeat);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0), bf = before.estimate(c.inputs, 0);
  Object.assign(c, {
    r,
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dm: Math.log(nm.estimate / c.price),
    db: Math.log(bf.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    inBefore: c.price >= bf.low && c.price <= bf.high,
    half: Math.log(r.high / r.low) / 2,
    halfBefore: Math.log(bf.high / bf.low) / 2,
    corrected: !!r.market?.model,
    correctedBefore: !!bf.market?.model,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
if (!everyday.length) {
  console.log("no ads yet: collect model/thirtysixth_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 46;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => (rows.length ? r1(median(rows.map((c) => Math.abs(c[k])))) : null);
const share = (rows, k) => (rows.length ? r1(rows.filter((c) => c[k]).length / rows.length) : null);
const gain = (rows, k) => (rows.length ? Math.round((missOf(rows, k) - missOf(rows)) * 10) / 10 : null);

// Rule 1: the refit, against the corrections the thirty-fourth and thirty-fifth tests ran with
const either = everyday.filter((c) => c.corrected || c.correctedBefore);
const rule1 = { ads: either.length, pages: pagesOf(either).length, median_miss: missOf(either), median_miss_before: missOf(either, "db"), median_miss_without: missOf(either, "dm"), interval_90_gain: either.length ? boot(either, (rs) => gain(rs, "db")) : null, interval_90_gain_over_none: either.length ? boot(either, (rs) => gain(rs, "dm")) : null };
rule1.refit_stays = !(rule1.interval_90_gain && rule1.interval_90_gain[1] < 0);

// Rule 2: the 2015-19 range for corrected models
const RR = recentTested;
const recentYear = (c) => !!RR && c.year >= RR.from && c.year <= RR.until;
const sdNow = Object.values(tested).find((v) => v.range_sd != null)?.range_sd ?? null;
const rangeWith = (sd) => Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, { ...v, ...(v.range_sd != null ? { range_sd: sd } : {}) }]));
const insideWith = (rows, sd, recentSd) => {
  const eng = engineWith(rangeWith(sd), RR ? { ...RR, extra_sd: recentSd } : RR);
  return rows.filter((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  }).length / rows.length;
};
const main19 = everyday.filter((c) => c.corrected && c.year <= 2019);
const rule2 = { ads: main19.length, range_sd: sdNow, in_range: share(main19, "inRange"), in_range_before: share(main19, "inBefore"), interval_90: main19.length ? boot(main19, (rs) => share(rs, "inRange")) : null };
rule2.widen = rule1.refit_stays && !!rule2.interval_90 && rule2.interval_90[1] < 80;
if (rule2.widen) {
  rule2.grid = [];
  for (let i = Math.round((sdNow ?? 0) * 100) + 1; i <= 60; i++) {
    const s = insideWith(main19, i / 100, RR?.extra_sd ?? 0);
    rule2.grid.push({ range_sd: i / 100, in_range: r1(s) });
    if (s >= 0.8) {
      rule2.new_range_sd = i / 100;
      break;
    }
  }
}
const sdAfter2 = rule2.new_range_sd ?? sdNow;

// Rule 3: the 2020-21 range
const recent = everyday.filter(recentYear);
const rule3 = { ads: recent.length, extra_sd: RR?.extra_sd ?? null, in_range: share(recent, "inRange"), in_range_before: share(recent, "inBefore"), interval_90: recent.length ? boot(recent, (rs) => share(rs, "inRange")) : null };
rule3.widen = rule1.refit_stays && !!rule3.interval_90 && rule3.interval_90[1] < 80;
if (rule3.widen) {
  rule3.grid = [];
  for (let i = Math.round((RR?.extra_sd ?? 0) * 100) + 1; i <= 11; i++) {
    const s = insideWith(recent, sdAfter2, i / 100);
    rule3.grid.push({ extra_sd: i / 100, in_range: r1(s) });
    rule3.new_extra_sd = i / 100;
    if (s >= 0.8) break;
  }
}
const leanScore = { ads: everyday.length, median_lean: r3(median(everyday.map((c) => c.d))), interval_90: boot(everyday, (rs) => median(rs.map((c) => c.d))).map(r3) };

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
    ? { cars: rows.length, bias: r1(median(rows.map((c) => c.d))), median_miss: missOf(rows), median_miss_before: missOf(rows, "db"), median_miss_no_model: missOf(rows, "dm"), in_range: share(rows, "inRange"), in_range_before: share(rows, "inBefore"), mean_half_width: r1(rows.reduce((a, c) => a + c.half, 0) / rows.length), mean_half_width_before: r1(rows.reduce((a, c) => a + c.halfBefore, 0) / rows.length) }
    : null;
for (const p of pagesOf(everyday)) {
  const s = score(p);
  console.log(p[0].page.padEnd(42), String(p.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 48 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.range_sd != null ? { factor: v.factor, range_sd: v.range_sd } : { factor: v.factor }])),
  make_factors_version: Object.fromEntries(Object.entries(testedMake || {}).map(([k, v]) => [k, v.factor])),
  paste_version: { n0: paste.n0, q10: paste.q10, q90: paste.q90 },
  age_factor_version: ageTested,
  reborn_version: rebornTested,
  new_factor_version: newTested,
  newer_version: newerTested,
  recent_range_version: recentTested,
  mileage_factor_version: mileageTested ? { from_miles: mileageTested.from_miles, cap_miles: mileageTested.cap_miles, before: mileageTested.before, per_100k_older: mileageTested.per_100k_older, per_100k: mileageTested.per_100k } : null,
  factor_sd_version: factorSd,
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: { ...score(everyday), interval_90: { median_miss: boot(everyday, (rs) => missOf(rs)), in_range: boot(everyday, (rs) => share(rs, "inRange")) } },
  lean: leanScore,
  rule_refit: rule1,
  rule_range: rule2,
  rule_recent: rule3,
  by_group: { model_corrected: score(everyday.filter((c) => c.corrected)), not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_span: { "2015-19": score(everyday.filter((c) => c.year <= 2019)), "2020-21": score(recent) },
  before_version: beforeVersion,
  before_recent_version: beforeRecent,
  by_years: Object.fromEntries([2015, 2016, 2017, 2018, 2019, 2020, 2021].map((y) => [y, score(everyday.filter((c) => c.year === y))]).filter(([, v]) => v)),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)", newer_version: "(stored)", before_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.thirtysixth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.thirtysixth_check");
}
if (process.argv.includes("--apply")) {
  if (!rule1.refit_stays) {
    // rule 1: the corrections and ranges the thirty-fourth and thirty-fifth tests ran with come back
    market.model_factors = Object.fromEntries(Object.entries(beforeVersion).map(([k, v]) => [k, { ...market.model_factors[k], ...v }]));
    if (beforeRecent) market.recent_range = { ...market.recent_range, extra_sd: beforeRecent.extra_sd };
    market.model_calibration = { ...market.model_calibration, reverted_by: "the thirty-sixth fresh test's rule 1" };
  } else {
    if (rule2.new_range_sd != null) {
      for (const v of Object.values(market.model_factors)) if (v.range_sd != null) v.range_sd = rule2.new_range_sd;
      market.model_calibration = { ...market.model_calibration, range_sd_from: "the thirty-sixth fresh test's rule 2" };
    }
    if (rule3.new_extra_sd != null) market.recent_range = { ...market.recent_range, extra_sd: rule3.new_extra_sd, extra_sd_from: "the thirty-sixth fresh test's rule 3" };
  }
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("refit stays:", rule1.refit_stays, " range sd:", rule2.new_range_sd ?? rule2.range_sd, " 2020-21 extra sd:", rule3.new_extra_sd ?? rule3.extra_sd);
}
