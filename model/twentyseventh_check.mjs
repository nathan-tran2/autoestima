// Twenty-seventh fresh test, written down before any of its ads were collected (Dec 21, 2026, late morning).
//
// Why: 2015-2021 cars are the heart of the site (1,718 of the pooled ads, and the years our 2021 listings
// know best), but no random draw of them has run since the fourteenth test. Since then the model corrections
// were refit three times (with the eighteenth's, nineteenth's and the newest-years tests' ads), the range sd
// for corrected models went from 0.05 to 0.03, and the main corrections now stop at 2021. None of that has
// been checked on fresh 2015-21 ads. This is that check, larger than the earlier draws.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is.
// - The draw (run `node model/twentyseventh_check.mjs --draw`; deterministic, seed 20261237): 20 families
//   from FRAME (the tenth to fourteenth tests' frame), weighted by 2021 listings, each with one two-year
//   window starting 2015-2020 among the years it was sold, kept off any model year within one of an earlier
//   random draw's pick for that family (the tenth to fourteenth tests); and 40 metros from METROS (none used
//   or listed by any earlier search), two per family.
// - Collection and screens exactly as the twenty-fifth: Autotrader, used, within 100 miles, the heading must
//   be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped, collector cars set
//   aside. A page with no ads stays empty; nothing is substituted.
// - Scored with the site as deployed, against the same without the model corrections.
// - Rule 1, the model corrections: they keep applying to 2015-21 unless the 90% interval of their gain in
//   typical miss (miss without them minus with them), on the ads they touch, lies wholly below zero; then
//   they come out.
// - Rule 2, the range for corrected models (sd 0.03): if the 90% interval of the share of asks inside the
//   range, on ads of corrected models, lies wholly below 80%, their range sd goes up to the smallest 0.01 step
//   that puts 80% of those ads inside. It only goes up: one test doesn't narrow a range (the twenty-fifth's
//   lesson); a range holding more than 80% is reported.
// - Reported, not ruled on: the lean, each window, each model, models with no correction, the paste step.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/twentyseventh_check.mjs --draw     (prints the draw)
//   node model/twentyseventh_check.mjs            (prints the scores)
//   node model/twentyseventh_check.mjs --write    (also stores them in public/data/market.json as twentyseventh_check)
//   node model/twentyseventh_check.mjs --apply    (carries out rules 1 and 2; run once, after the result was reported)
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
// earlier random draws of 2015-21 cars (the tenth to fourteenth tests): first model year of each window
const EARLIER = {"jeep|wrangler":  [2019, 2015], "ram|2500":  [2017], "honda|accord":  [2016, 2018], "kia|optima":  [2016, 2019], "ford|mustang":  [2016], "ford|explorer":  [2017, 2015], "gmc|acadia":  [2019], "toyota|tundra":  [2016], "kia|soul":  [2017, 2015, 2019], "honda|cr-v":  [2016, 2019], "ford|f-150":  [2016, 2018], "toyota|rav4":  [2019, 2016], "gmc|sierra 1500":  [2019], "audi|q5":  [2019], "volkswagen|jetta":  [2015], "chevrolet|silverado 2500hd":  [2018, 2015], "toyota|highlander":  [2019], "chevrolet|silverado 1500":  [2017, 2019], "chevrolet|impala":  [2015], "toyota|prius":  [2018, 2016], "ford|focus":  [2016], "subaru|outback":  [2015, 2018], "audi|a4":  [2018], "ram|3500":  [2017], "ford|expedition":  [2019, 2016], "honda|odyssey":  [2019, 2016], "hyundai|elantra":  [2018], "dodge|challenger":  [2019], "jeep|cherokee":  [2018], "chevrolet|cruze":  [2017], "ford|f-250":  [2018], "jeep|grand cherokee":  [2016], "volkswagen|passat":  [2017], "nissan|rogue":  [2018], "chevrolet|tahoe":  [2016, 2018], "ram|1500":  [2019], "ford|f-350":  [2019], "cadillac|srx":  [2015], "lexus|gs 350":  [2018], "volkswagen|cc":  [2015], "nissan|leaf":  [2015], "toyota|yaris":  [2017], "buick|verano":  [2015], "subaru|wrx":  [2015], "buick|lacrosse":  [2016], "cadillac|ats":  [2018], "volkswagen|beetle":  [2018], "cadillac|xts":  [2017], "lincoln|mkx":  [2015], "chevrolet|silverado 3500hd":  [2017], "nissan|juke":  [2015], "bmw|x3":  [2018], "dodge|grand caravan":  [2015], "toyota|camry":  [2019], "kia|sportage":  [2017], "honda|pilot":  [2017], "acura|mdx":  [2015], "ford|fusion":  [2015], "kia|sorento":  [2018]};
// none used or listed by any earlier search
const METROS = [
  ["Hereford", "tx", "79045"], ["Lamesa", "tx", "79331"], ["Graham", "tx", "76450"], ["Hillsboro", "tx", "76645"], ["El Campo", "tx", "77437"],
  ["Carthage", "tx", "75633"], ["Chickasha", "ok", "73018"], ["Idabel", "ok", "74745"], ["Coffeyville", "ks", "67337"], ["Norton", "ks", "67654"],
  ["Wayne", "ne", "68787"], ["Denison", "ia", "51442"], ["Keokuk", "ia", "52632"], ["Charles City", "ia", "50616"], ["Redwood Falls", "mn", "56283"],
  ["Dodgeville", "wi", "53533"], ["Ironwood", "mi", "49938"], ["Sturgis", "mi", "49091"], ["Angola", "in", "46703"], ["Greencastle", "in", "46135"],
  ["Mount Carmel", "il", "62863"], ["Gallipolis", "oh", "45631"], ["Bucyrus", "oh", "44820"], ["Towanda", "pa", "18848"], ["Warren", "pa", "16365"],
  ["Cobleskill", "ny", "12043"], ["Hudson", "ny", "12534"], ["Willimantic", "ct", "06226"], ["Seaford", "de", "19973"], ["Covington", "va", "24426"],
  ["Point Pleasant", "wv", "25550"], ["Albemarle", "nc", "28001"], ["Cheraw", "sc", "29520"], ["Fitzgerald", "ga", "31750"], ["Starke", "fl", "32091"],
  ["Brewton", "al", "36426"], ["Kosciusko", "ms", "39090"], ["Morehead", "ky", "40351"], ["Blytheville", "ar", "72315"], ["Jennings", "la", "70546"],
  ["Lovington", "nm", "88260"], ["Nogales", "az", "85621"], ["Prineville", "or", "97754"], ["Sunnyside", "wa", "98944"],
];
function draw() {
  let s = 20261237 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(FRAME).map(([k, [n, first = 2015, last = 2021]]) => ({ k, n, first, last }));
  const picks = [];
  while (picks.length < 20) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    const lo = Math.max(2015, p.first), hi = Math.min(2020, p.last - 1);
    const years = [];
    for (let y = lo; y <= hi; y++) if (!(EARLIER[p.k] || []).some((e) => Math.abs(y - e) <= 1)) years.push(y);
    if (!years.length) continue; // every window overlaps an earlier draw's: draw another family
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
const stored = market.twentyseventh_check;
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
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const engineWith = (model_factors, age = ageTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      factor_sd: factorSd,
      make_factors: testedMake,
      reborn: rebornTested,
      new_factor: newTested,
      newer: newerTested,
      ...(age ? { age_factor: age } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v }])) } : {}),
    })
  );
const site = engineWith(tested), noAge = engineWith(tested, null), noModel = engineWith(null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("twentyseventh_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "twentyseventh_listings.csv"))) {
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
const all = fs.existsSync(here + "twentyseventh_listings.csv") ? load("twentyseventh_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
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
  console.log("no ads yet: collect model/twentyseventh_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 37;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => r1(median(rows.map((c) => Math.abs(c[k]))));
const share = (rows, k) => r1(rows.filter((c) => c[k]).length / rows.length);

// Rule 1: the model corrections
const gain = (rows, k) => (rows.length ? Math.round((missOf(rows, k) - missOf(rows)) * 10) / 10 : null);
const touched = everyday.filter((c) => c.corrected);
const rule1 = { ads: touched.length, pages: pagesOf(touched).length, median_miss: missOf(touched), median_miss_without: missOf(touched, "dm"), interval_90_gain: touched.length ? boot(touched, (rs) => gain(rs, "dm")) : null };
rule1.corrections_stay = !(rule1.interval_90_gain && rule1.interval_90_gain[1] < 0);

// Rule 2: the range for corrected models (with rule 1's outcome as tested: only checked if they stay)
const rangeWith = (sd) => Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, { ...v, ...(v.range_sd != null ? { range_sd: sd } : {}) }]));
const rule2 = { ads: touched.length, range_sd: Object.values(tested).find((v) => v.range_sd != null)?.range_sd ?? null, in_range: touched.length ? share(touched, "inRange") : null, interval_90: touched.length ? boot(touched, (rs) => share(rs, "inRange")) : null };
rule2.widen = rule1.corrections_stay && !!rule2.interval_90 && rule2.interval_90[1] < 80;
if (rule2.widen) {
  rule2.grid = [];
  for (let i = Math.round((rule2.range_sd ?? 0) * 100) + 1; i <= 60; i++) {
    const x = i / 100, eng = engineWith(rangeWith(x));
    const n = touched.filter((c) => {
      const r = eng.estimate(c.inputs, 0);
      return c.price >= r.low && c.price <= r.high;
    }).length;
    rule2.grid.push({ range_sd: x, in_range: r1(n / touched.length) });
    if (n / touched.length >= 0.8) {
      rule2.new_range_sd = x;
      break;
    }
  }
}
const untouched = everyday.filter((c) => !c.corrected);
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
    ? { cars: rows.length, bias: r1(median(rows.map((c) => c.d))), bias_without_age: r1(median(rows.map((c) => c.dn))), median_miss: missOf(rows), median_miss_without_age: missOf(rows, "dn"), median_miss_no_model: missOf(rows, "dm"), in_range: share(rows, "inRange"), in_range_without_age: share(rows, "inNoAge"), mean_half_width: r1(rows.reduce((a, c) => a + c.half, 0) / rows.length) }
    : null;
for (const p of pagesOf(everyday)) {
  const s = score(p);
  console.log(p[0].page.padEnd(42), String(p.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 50 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.range_sd != null ? { factor: v.factor, range_sd: v.range_sd } : { factor: v.factor }])),
  make_factors_version: Object.fromEntries(Object.entries(testedMake || {}).map(([k, v]) => [k, v.factor])),
  paste_version: { n0: paste.n0, q10: paste.q10, q90: paste.q90 },
  age_factor_version: ageTested,
  reborn_version: rebornTested,
  new_factor_version: newTested,
  newer_version: newerTested,
  factor_sd_version: factorSd,
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: { ...score(everyday), interval_90: { median_miss: boot(everyday, (rs) => missOf(rs)), in_range: boot(everyday, (rs) => share(rs, "inRange")) } },
  lean: leanScore,
  rule_corrections: rule1,
  rule_range: rule2,
  by_group: { model_corrected: score(touched), not_corrected: score(untouched) },
  by_years: Object.fromEntries([2015, 2016, 2017, 2018, 2019, 2020, 2021].map((y) => [y, score(everyday.filter((c) => c.year === y))]).filter(([, v]) => v)),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)", newer_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.twentyseventh_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.twentyseventh_check");
}
if (process.argv.includes("--apply")) {
  if (!rule1.corrections_stay) {
    // rule 1: the main corrections come out for 2015-21 (the newest-years ones are separate keys and stay)
    for (const k of Object.keys(market.model_factors)) if (!k.includes("@")) delete market.model_factors[k];
  } else if (rule2.widen && rule2.new_range_sd != null) {
    for (const v of Object.values(market.model_factors)) if (v.range_sd != null) v.range_sd = rule2.new_range_sd;
    market.model_calibration = { ...market.model_calibration, range_sd_from: "the twenty-seventh fresh test's rule 2" };
  }
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("rule 1 stays:", rule1.corrections_stay, " range sd:", rule2.new_range_sd ?? rule2.range_sd);
}
