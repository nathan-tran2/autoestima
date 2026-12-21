// Thirty-ninth fresh test, written down before any of its ads were collected (Dec 21, 2026, night).
//
// Why: cars from before 2015 are the weakest group (18% typical miss pooled), but most of those ads were priced
// before the mileage factor, the state factors and the latest refits. The thirty-fifth test's 70 older ads
// missed by 13.6%. This is a random draw of older cars only, with everything as deployed, to measure where
// they stand now, and to check the older-car range: the thirty-fifth set its extra sd at 0.14 with a
// corrected-model sd of 0.01, and that sd is now 0.05, which widens older ranges a little.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is.
// - The draw (run `node model/thirtyninth_check.mjs --draw`; deterministic, seed 20261249): 24 families from
//   OLD_FRAME, weighted by 2021 listings, each with one two-year window, 2006-07, 2008-09, 2010-11 or 2013-14,
//   among those it was sold in and not sharing a model year with any earlier older-car test's pick for that
//   family (the fifteenth, sixteenth, twenty-fifth, twenty-sixth, thirty-first and thirty-fifth); and 48 metros
//   from METROS (model3/metros39.py: none used or listed by any earlier search, at least 100 miles apart, each
//   with 40 or more zip codes within 30 miles), two per family.
// - Collection and screens exactly as the thirty-eighth.
// - Scored with the site as deployed, against the same without the mileage factor and without the model
//   corrections; the state factors are reported as well.
// - Rule 1, the older-car range: only if the 90% interval of this test's share inside lies wholly below or
//   wholly above 80% is the older extra sd reset to the smallest 0.01 step that puts 80% of all seven older-car
//   tests' pre-2015 ads inside, priced with the engine this test ran with.
// - Reported, not ruled on: the mileage factor and the state factors on these ads, each mileage band, each
//   window, each model, the paste step.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/thirtyninth_check.mjs --draw     (prints the draw)
//   node model/thirtyninth_check.mjs            (prints the scores)
//   node model/thirtyninth_check.mjs --write    (also stores them in public/data/market.json as thirtyninth_check)
//   node model/thirtyninth_check.mjs --apply    (carries out rule 1; run once, after the result was reported)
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
const FIFTEENTH = {
  "toyota|sienna": 2012, "gmc|acadia": 2008, "kia|soul": 2010, "honda|civic": 2008, "jeep|wrangler": 2010, "subaru|impreza": 2008, "chrysler|200": 2012,
  "chevrolet|equinox": 2012, "chevrolet|colorado": 2012, "ford|f-150": 2012, "chevrolet|silverado 1500": 2012, "chevrolet|malibu": 2012, "ram|1500": 2010,
  "cadillac|srx": 2012, "toyota|camry": 2008,
};
const SIXTEENTH = {
  "volkswagen|tiguan": 2008, "jeep|wrangler": 2006, "toyota|4runner": 2006, "dodge|grand caravan": 2006, "subaru|legacy": 2013, "subaru|forester": 2010,
  "gmc|sierra 1500": 2013, "ford|f-150": 2010, "cadillac|escalade": 2010, "ford|f-250": 2013, "honda|civic": 2010, "mercedes-benz|e-class": 2013,
  "toyota|camry": 2010, "ford|taurus": 2010, "nissan|pathfinder": 2013, "chevrolet|silverado 1500": 2010, "chrysler|town country": 2010,
  "chevrolet|corvette": 2006, "gmc|acadia": 2013, "toyota|prius": 2010,
};
const TWENTYFIFTH = {
  "honda|pilot": 2013, "toyota|camry": 2013, "chrysler|town country": 2008, "hyundai|elantra": 2010, "toyota|prius": 2013, "toyota|rav4": 2008,
  "audi|a4": 2006, "chevrolet|tahoe": 2008, "nissan|altima": 2006, "ford|explorer": 2006, "ford|ranger": 2010, "toyota|tacoma": 2010,
  "chrysler|300": 2010, "ford|f-150": 2006, "ford|f-350": 2008, "ford|expedition": 2010, "nissan|versa": 2008, "volkswagen|tiguan": 2013,
  "hyundai|sonata": 2013, "dodge|grand caravan": 2013, "ram|2500": 2013, "chevrolet|silverado 1500": 2008, "gmc|acadia": 2006, "honda|accord": 2008,
  "chevrolet|equinox": 2008,
};
const TWENTYSIXTH = {
  "hyundai|elantra": 2006, "volkswagen|jetta": 2008, "ford|f-250": 2010, "honda|cr-v": 2006, "mercedes-benz|c-class": 2013, "gmc|yukon": 2006,
  "honda|accord": 2006, "bmw|x3": 2013, "dodge|charger": 2008, "toyota|tacoma": 2006, "chevrolet|tahoe": 2013, "dodge|durango": 2006,
  "jeep|cherokee": 2013, "honda|civic": 2006, "nissan|altima": 2013, "hyundai|tucson": 2008, "gmc|sierra 2500hd": 2006, "ford|f-150": 2008,
  "ford|f-350": 2010, "jeep|grand cherokee": 2013, "toyota|corolla": 2008, "ford|ranger": 2006, "chevrolet|silverado 1500": 2006,
  "hyundai|sonata": 2008, "chevrolet|cruze": 2013,
};
const THIRTYFIRST = {
  "cadillac|cts": 2010, "cadillac|srx": 2006, "nissan|altima": 2010, "hyundai|tucson": 2006, "toyota|camry": 2006, "chevrolet|tahoe": 2010,
  "chevrolet|impala": 2010, "gmc|acadia": 2010, "hyundai|sonata": 2010, "buick|enclave": 2008, "hyundai|santa fe": 2006, "gmc|sierra 1500": 2008,
  "subaru|forester": 2006, "kia|sportage": 2006, "jeep|wrangler": 2013, "ram|1500": 2013, "toyota|tacoma": 2008, "chrysler|300": 2013,
  "chevrolet|silverado 2500hd": 2013, "ford|escape": 2008, "ford|explorer": 2010, "bmw|x5": 2008, "nissan|rogue": 2008, "ram|2500": 2010,
  "chrysler|200": 2010,
};
const THIRTYFIFTH = {
  "chevrolet|camaro": 2013, "nissan|rogue": 2013, "hyundai|sonata": 2006, "kia|forte": 2010, "honda|accord": 2010, "cadillac|srx": 2010,
  "toyota|tundra": 2013, "subaru|impreza": 2013, "hyundai|elantra": 2008, "chevrolet|tahoe": 2006, "hyundai|santa fe": 2008, "chevrolet|corvette": 2013,
};
const overlaps = (y, k) => [FIFTEENTH[k], SIXTEENTH[k], TWENTYFIFTH[k], TWENTYSIXTH[k], THIRTYFIRST[k], THIRTYFIFTH[k]].some((p) => p != null && y <= p + 1 && y + 1 >= p);
// earlier random draws of 2015-21 cars (the tenth to fourteenth, twenty-seventh to thirtieth and thirty-fourth tests): first model year of each window
const EARLIER = {"jeep|wrangler": [2019, 2015, 2017], "ram|2500": [2017, 2020], "honda|accord": [2016, 2018], "kia|optima": [2016, 2019], "ford|mustang": [2016, 2020], "ford|explorer": [2017, 2015, 2019], "gmc|acadia": [2019], "toyota|tundra": [2016, 2020], "kia|soul": [2017, 2015, 2019], "honda|cr-v": [2016, 2019], "ford|f-150": [2016, 2018, 2020], "toyota|rav4": [2019, 2016], "gmc|sierra 1500": [2019, 2017, 2015], "audi|q5": [2019], "volkswagen|jetta": [2015, 2020], "chevrolet|silverado 2500hd": [2018, 2015, 2020], "toyota|highlander": [2019, 2016], "chevrolet|silverado 1500": [2017, 2019, 2015], "chevrolet|impala": [2015, 2017, 2020], "toyota|prius": [2018, 2016], "ford|focus": [2016], "subaru|outback": [2015, 2018], "audi|a4": [2018], "ram|3500": [2017, 2020], "ford|expedition": [2019, 2016], "honda|odyssey": [2019, 2016], "hyundai|elantra": [2018], "dodge|challenger": [2019], "jeep|cherokee": [2018, 2015], "chevrolet|cruze": [2017, 2015], "ford|f-250": [2018, 2020], "jeep|grand cherokee": [2016, 2018], "volkswagen|passat": [2017, 2020], "nissan|rogue": [2018], "chevrolet|tahoe": [2016, 2018], "ram|1500": [2019, 2016], "ford|f-350": [2019], "cadillac|srx": [2015], "lexus|gs 350": [2018], "volkswagen|cc": [2015], "nissan|leaf": [2015], "toyota|yaris": [2017], "buick|verano": [2015], "subaru|wrx": [2015], "buick|lacrosse": [2016, 2018], "cadillac|ats": [2018], "volkswagen|beetle": [2018], "cadillac|xts": [2017], "lincoln|mkx": [2015], "chevrolet|silverado 3500hd": [2017], "nissan|juke": [2015], "bmw|x3": [2018, 2020], "dodge|grand caravan": [2015, 2020], "toyota|camry": [2019, 2017, 2015], "kia|sportage": [2017, 2020], "honda|pilot": [2017, 2020], "acura|mdx": [2015, 2020], "ford|fusion": [2015, 2018], "kia|sorento": [2018, 2016], "dodge|journey": [2017, 2019], "nissan|murano": [2020], "ford|edge": [2018], "honda|fit": [2016], "nissan|maxima": [2020], "ford|escape": [2016, 2020], "mercedes-benz|c-class": [2017, 2020], "toyota|corolla": [2016, 2020], "ford|fiesta": [2016], "chevrolet|colorado": [2020], "nissan|titan": [2020], "lexus|rx 350": [2020], "hyundai|sonata": [2016, 2020], "toyota|tacoma": [2018], "hyundai|accent": [2017], "jeep|patriot": [2015], "chevrolet|corvette": [2017, 2020], "nissan|altima": [2019], "chevrolet|malibu": [2017, 2020], "ford|ranger": [2019], "honda|civic": [2018], "jeep|compass": [2020], "mazda|mazda3": [2020, 2015], "buick|enclave": [2020], "chevrolet|camaro": [2020], "subaru|impreza": [2020], "chrysler|300": [2020], "dodge|charger": [2020, 2015], "toyota|sienna": [2020], "gmc|sierra 2500hd": [2020], "bmw|x5": [2020], "chevrolet|traverse": [2020], "chevrolet|equinox": [2020, 2016], "kia|forte": [2020], "nissan|sentra": [2020], "hyundai|santa fe": [2020], "subaru|forester": [2020], "toyota|avalon": [2020], "dodge|durango": [2020], "subaru|legacy": [2020], "nissan|frontier": [2020], "gmc|terrain": [2020], "nissan|versa": [2020], "mercedes-benz|e-class": [2020], "nissan|pathfinder": [2020], "toyota|4runner": [2015], "ford|taurus": [2018]};
// none used or listed by any earlier search (model3/metros39.py)
const METROS = [
  ["Fairdale", "ky", "40118"], ["Laguna Beach", "ca", "92651"], ["Wake", "va", "23176"], ["Pine Mountain Valley", "ga", "31823"], ["Whitinsville", "ma", "01588"],
  ["Elon", "nc", "27244"], ["Robbinsville", "nj", "08691"], ["Alabaster", "al", "35114"], ["Cockeysville", "md", "21030"], ["Oakdale", "il", "62268"],
  ["West Mifflin", "pa", "15123"], ["Toms Brook", "va", "22660"], ["San Gregorio", "ca", "94074"], ["Penobscot", "me", "04476"], ["Webbville", "ky", "41180"],
  ["Vilonia", "ar", "72173"], ["Claypool", "in", "46510"], ["Fort Ann", "ny", "12827"], ["Hopedale", "il", "61747"], ["Pelion", "sc", "29123"],
  ["Saint Marys", "ks", "66536"], ["Park Ridge", "il", "60068"], ["Philo", "oh", "43771"], ["Mesa", "az", "85204"], ["Van Dyne", "wi", "54979"],
  ["Eden Prairie", "mn", "55346"], ["Bellevue", "wa", "98008"], ["Lopez", "pa", "18628"], ["Venus", "tx", "76084"], ["Bonaparte", "ia", "52620"],
  ["Erbacon", "wv", "26203"], ["Howard City", "mi", "49329"], ["Walland", "tn", "37886"], ["Kerhonkson", "ny", "12446"], ["Johnston", "ia", "50131"],
  ["Lehi", "ut", "84043"], ["Freedom", "nh", "03836"], ["North Palm Beach", "fl", "33408"], ["Winterville", "ga", "30683"], ["Ruskin", "fl", "33570"],
  ["Highlands", "tx", "77562"], ["Fowler", "ca", "93625"], ["Silverwood", "mi", "48760"], ["Gravette", "ar", "72736"], ["Byron", "ny", "14422"],
  ["Edmond", "ok", "73025"], ["Camas", "wa", "98607"], ["Brighton", "co", "80603"],
];
function draw() {
  let s = 20261249 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (frame, n, windowsOf) => {
    const left = Object.entries(frame).map(([k, [w, first, last]]) => ({ k, n: w, first, last })).filter((p) => !picks.some((q) => q.key === p.k));
    let got = 0;
    while (got < n && left.length) {
      const tot = left.reduce((a, x) => a + x.n, 0);
      let u = rand() * tot, i = 0;
      while (u >= left[i].n) u -= left[i++].n;
      const [p] = left.splice(i, 1);
      const years = windowsOf(p);
      if (!years.length) continue;
      picks.push({ key: p.k, year: years[Math.floor(rand() * years.length)] });
      got++;
    }
  };
  const picks = [];
  pick(OLD_FRAME, 24, (p) => [2006, 2008, 2010, 2013].filter((y) => y + 1 >= p.first && y <= p.last && !overlaps(y, p.k)));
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
const stored = market.thirtyninth_check;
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
const stateTested = stored ? stored.state_factors_version ?? null : market.state_factors ? { factors: market.state_factors.factors, viewed: market.state_factors.viewed } : null;
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _rr, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const engineWith = (model_factors, mileage = mileageTested, age = ageTested, states = stateTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      recent_range: recentTested,
      mileage_factor: mileage,
      state_factors: states,
      factor_sd: factorSd,
      make_factors: testedMake,
      reborn: rebornTested,
      new_factor: newTested,
      newer: newerTested,
      ...(age ? { age_factor: age } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v }])) } : {}),
    })
  );
const site = engineWith(tested), noMile = engineWith(tested, null), noModel = engineWith(null), noState = engineWith(tested, mileageTested, ageTested, null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("thirtyninth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "thirtyninth_listings.csv"))) {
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
      return { make, model, trim, year: +year, miles: +miles, price: +price, city, inputs, page: `${make} ${model} · ${city}`, key: [make, model, year, miles, price].join("|").toLowerCase() };
  });
const all = fs.existsSync(here + "thirtyninth_listings.csv") ? load("thirtyninth_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
const fresh = all.filter((c) => !c.repeat);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
const FROM = mileageTested?.from_miles ?? 100000, BEFORE = ageTested?.before ?? 2015;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0), nmi = noMile.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0), ns = noState.estimate(c.inputs, 0);
  Object.assign(c, {
    r,
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dx: Math.log(nmi.estimate / c.price),
    dm: Math.log(nm.estimate / c.price),
    ds: Math.log(ns.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    inNoMile: c.price >= nmi.low && c.price <= nmi.high,
    half: Math.log(r.high / r.low) / 2,
    corrected: !!r.market?.model,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
if (!everyday.length) {
  console.log("no ads yet: collect model/thirtyninth_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 41;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => (rows.length ? r1(median(rows.map((c) => Math.abs(c[k])))) : null);
const share = (rows, k) => (rows.length ? r1(rows.filter((c) => c[k]).length / rows.length) : null);
const gain = (rows, k) => (rows.length ? Math.round((missOf(rows, k) - missOf(rows)) * 10) / 10 : null);
const leanOf = (rows) => (rows.length ? median(rows.map((c) => c.d)) : null);

// reported: the mileage factor, on ads past 100,000 miles
const past = everyday.filter((c) => c.miles > FROM);
const rule1 = {
  ads: past.length, pages: pagesOf(past).length, older: past.filter((c) => c.year < BEFORE).length,
  slopes: mileageTested ? { older: mileageTested.per_100k_older, main: mileageTested.per_100k } : null,
  median_miss: missOf(past), median_miss_without: missOf(past, "dx"),
  mean_miss: r1(mean(past.map((c) => Math.abs(c.d)))), mean_miss_without: r1(mean(past.map((c) => Math.abs(c.dx)))),
  median_lean: r3(leanOf(past)), median_lean_without: r3(median(past.map((c) => c.dx))),
  in_range: share(past, "inRange"), in_range_without: share(past, "inNoMile"),
  interval_90_gain: boot(past, (rs) => gain(rs, "dx")), interval_90_lean: boot(past, leanOf).map(r3),
};
rule1.stays = !(rule1.interval_90_gain[1] < 0);
rule1.refit_due = rule1.stays && (rule1.interval_90_lean[0] > 0 || rule1.interval_90_lean[1] < 0);

// Rule 1: the older-car range, on all seven older-car tests' pre-2015 ads (each counted once, the first test to price it keeping it)
const pre = everyday.filter((c) => c.year < BEFORE);
const rangeHere = { ads: pre.length, deployed_extra_sd: ageTested?.extra_sd ?? 0, in_range: share(pre, "inRange"), interval_90: pre.length ? boot(pre, (rs) => share(rs, "inRange")) : null };
rangeHere.reset_due = !!rangeHere.interval_90 && (rangeHere.interval_90[1] < 80 || rangeHere.interval_90[0] > 80);
const OLDER = ["fifteenth_listings.csv", "sixteenth_listings.csv", "twentyfifth_listings.csv", "twentysixth_listings.csv", "thirtyfirst_listings.csv", "thirtyfifth_listings.csv"];
const olderAds = [];
{
  const seen = new Set();
  for (const f of OLDER)
    for (const c of fs.existsSync(here + f) ? load(f) : []) {
      if (seen.has(c.key) || c.year >= BEFORE || collectorCheck(c.make, c.model, c.trim || "")) continue;
      seen.add(c.key);
      if (site.estimate(c.inputs, 0).collector) continue;
      olderAds.push({ ...c, test: f.split("_")[0] });
    }
  for (const c of pre) if (!seen.has(c.key)) olderAds.push({ ...c, test: "thirtyninth" });
}
const insideOf = (rows, age, mileage = mileageTested) => {
  const eng = engineWith(tested, mileage, age);
  return rows.filter((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  }).length / rows.length;
};
const rule2 = { ads: olderAds.length, by_test: Object.fromEntries(OLDER.concat("thirtyninth_listings.csv").map((f) => [f.split("_")[0], olderAds.filter((c) => c.test === f.split("_")[0]).length])) };
rule2.reset_due = rangeHere.reset_due;
rule2.in_range_as_deployed = r1(insideOf(olderAds, ageTested));
rule2.in_range_without_mileage = r1(insideOf(olderAds, ageTested, null));
if (rule2.reset_due) {
  rule2.grid = [];
  for (let i = 0; i <= 60; i++) {
    const x = i / 100, s = insideOf(olderAds, { ...ageTested, extra_sd: x });
    rule2.grid.push({ extra_sd: x, in_range: r1(s) });
    if (s >= 0.8) {
      rule2.extra_sd = x;
      break;
    }
  }
}

// the model corrections, reported only
const touched = everyday.filter((c) => c.corrected);
const corrections = { ads: touched.length, pages: pagesOf(touched).length, median_miss: missOf(touched), median_miss_without: missOf(touched, "dm"), interval_90_gain: touched.length ? boot(touched, (rs) => gain(rs, "dm")) : null };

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
    ? { cars: rows.length, bias: r1(median(rows.map((c) => c.d))), bias_without_mileage: r1(median(rows.map((c) => c.dx))), median_miss: missOf(rows), median_miss_without_mileage: missOf(rows, "dx"), median_miss_no_model: missOf(rows, "dm"), median_miss_without_state: missOf(rows, "ds"), in_range: share(rows, "inRange"), in_range_without_mileage: share(rows, "inNoMile"), mean_half_width: r1(rows.reduce((a, c) => a + c.half, 0) / rows.length) }
    : null;
for (const p of pagesOf(everyday)) {
  const s = score(p);
  console.log(p[0].page.padEnd(42), String(p.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in", s.in_range);
}
const band = (c) => (c.miles <= 60000 ? "up to 60k" : c.miles <= 100000 ? "60-100k" : c.miles <= 150000 ? "100-150k" : c.miles <= 200000 ? "150-200k" : "200k+");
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
  state_factors_version: stateTested,
  mileage: rule1,
  state_factors: { ads: everyday.length, median_miss: missOf(everyday), median_miss_without: missOf(everyday, "ds"), interval_90_gain: boot(everyday, (rs) => gain(rs, "ds")) },
  range_this_test: rangeHere,
  rule_range: rule2,
  model_corrections: corrections,
  by_mileage: Object.fromEntries(["up to 60k", "60-100k", "100-150k", "150-200k", "200k+"].map((k) => [k, score(everyday.filter((c) => band(c) === k))])),
  by_years: Object.fromEntries(["2006-07", "2008-09", "2010-11", "2013-14"].map((k) => [k, score(everyday.filter((c) => c.year >= +k.slice(0, 4) && c.year <= +k.slice(0, 4) + 1))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)", newer_version: "(stored)", state_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.thirtyninth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.thirtyninth_check");
}
if (process.argv.includes("--apply")) {
  if (rule2.extra_sd != null) market.age_factor = { ...market.age_factor, extra_sd: rule2.extra_sd, extra_sd_from: "the thirty-ninth fresh test's rule 1, on all seven older-car tests' pre-2015 ads" };
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("age_factor.extra_sd:", market.age_factor?.extra_sd);
}
