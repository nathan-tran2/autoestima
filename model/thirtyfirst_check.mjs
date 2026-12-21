// Thirty-first fresh test, written down before any of its ads were collected (Dec 21, 2026, midday).
//
// Why: the twenty-sixth test's rule 2 set the older-car extra sd (model years before 2015) to 0.20 on all four
// older-car tests' ads together (81.0% inside), and the age factor (1.144) has been checked out of sample by the
// twenty-fifth and twenty-sixth. The 0.20 has not been checked on any ads it wasn't set on, and older cars are
// the weakest group in the pooled headline (19.7% typical miss on 289 ads). This test checks both on new ads.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is.
// - The draw (run `node model/thirtyfirst_check.mjs --draw`; deterministic, seed 20261241): 25 families from
//   OLD_FRAME (the sixteenth test's frame), weighted by 2021 listings, each with one two-year window, 2006-07,
//   2008-09, 2010-11 or 2013-14, among those it was sold in and not sharing a model year with the fifteenth's,
//   sixteenth's, twenty-fifth's or twenty-sixth's pick for that family; and 50 metros from METROS (none used or
//   listed by any earlier search; drawn from a US zip code table, at least 110 miles apart), two per family.
// - Collection and screens exactly as the twenty-sixth: Autotrader, used, within 100 miles, the heading must
//   be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped, collector cars set
//   aside. A page with no ads stays empty; nothing is substituted.
// - Scored with the site as deployed (age factor 1.144, extra sd 0.20), against the same without the age
//   factor and without the model corrections.
// - Rule 1, the age factor: as the twenty-sixth's rule 1. It stays unless the 90% interval of its gain in
//   typical miss lies wholly below zero; it is refit only if the 90% interval of the median lean with it lies
//   wholly above or below zero, then on all five older-car tests' ads together (the fifteenth, sixteenth,
//   twenty-fifth, twenty-sixth and this), each priced as deployed without the factor, exp(-median lean).
// - Rule 2, the older-car range: only if the 90% interval of this test's share inside lies wholly below or
//   wholly above 80% (the twenty-fifth's lesson: one test alone doesn't set it), the extra sd is reset to the
//   smallest 0.01 step from 0 that puts 80% of all five older-car tests' ads inside, each priced with the
//   engine this test ran with and the age factor as rule 1 leaves it. Otherwise it stays, and the share inside
//   on all five is reported.
// - Reported, not ruled on: the model corrections on these years, each window, each model, the paste step.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/thirtyfirst_check.mjs --draw     (prints the draw)
//   node model/thirtyfirst_check.mjs            (prints the scores)
//   node model/thirtyfirst_check.mjs --write    (also stores them in public/data/market.json as thirtyfirst_check)
//   node model/thirtyfirst_check.mjs --apply    (carries out rules 1 and 2; run once, after the result was reported)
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
// the fifteenth's, sixteenth's, twenty-fifth's and twenty-sixth's picks (first model year of each window): a family
// drawn again can't share a model year with them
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
const overlaps = (y, k) => [FIFTEENTH[k], SIXTEENTH[k], TWENTYFIFTH[k], TWENTYSIXTH[k]].some((p) => p != null && y <= p + 1 && y + 1 >= p);
// none used or listed by any earlier search
const METROS = [
  ["Bayard", "nm", "88023"], ["Darwin", "mn", "55324"], ["Green Lane", "pa", "18054"], ["Marengo", "il", "60152"], ["Kamas", "ut", "84036"],
  ["Shorter", "al", "36075"], ["Rehoboth Beach", "de", "19971"], ["Millis", "ma", "02054"], ["Collins", "ms", "39428"], ["Central City", "ia", "52214"],
  ["Lovell", "wy", "82431"], ["Sandstone", "wv", "25985"], ["Cummings", "nd", "58223"], ["Westport", "ct", "06880"], ["Valley", "ne", "68064"],
  ["Silver Lake", "ks", "66539"], ["Seal Rock", "or", "97376"], ["Toano", "va", "23168"], ["Oakwood", "ga", "30566"], ["Lyme", "nh", "03768"],
  ["Fairfield", "oh", "45014"], ["Franklin", "me", "04634"], ["Liberty", "nc", "27298"], ["Lone Star", "tx", "75668"], ["Smith", "nv", "89430"],
  ["Frazer", "mt", "59225"], ["Malo", "wa", "99150"], ["Braithwaite", "la", "70040"], ["Blair", "wi", "54616"], ["Bixby", "ok", "74008"],
  ["Corunna", "in", "46730"], ["Getzville", "ny", "14068"], ["Happy Jack", "az", "86024"], ["Poolesville", "md", "20837"], ["Lecanto", "fl", "34461"],
  ["Marquand", "mo", "63655"], ["Perrinton", "mi", "48871"], ["Gayville", "sd", "57031"], ["Krypton", "ky", "41754"], ["Humboldt", "tn", "38343"],
  ["Dermott", "ar", "71638"], ["Tollhouse", "ca", "93667"], ["Yellow Pine", "id", "83677"], ["Isle Of Palms", "sc", "29451"], ["Granada", "co", "81041"],
  ["Onida", "sd", "57564"], ["Palisade", "mn", "56469"], ["Overton", "nv", "89040"], ["Elba", "ne", "68835"], ["Brothers", "or", "97712"],
  ["Paoli", "co", "80746"],
];
function draw() {
  let s = 20261241 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(OLD_FRAME).map(([k, [n, first, last]]) => ({ k, n, first, last }));
  const picks = [];
  while (picks.length < 25) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    // the two-year windows with at least one model year the family was sold in, none shared with an earlier pick
    const years = [2006, 2008, 2010, 2013].filter((y) => y + 1 >= p.first && y <= p.last && !overlaps(y, p.k));
    if (!years.length) continue;
    picks.push({ key: p.k, year: years[Math.floor(rand() * years.length)] });
  }
  const metros = [...METROS], chosen = [];
  while (chosen.length < 50) chosen.push(metros.splice(Math.floor(rand() * metros.length), 1)[0]);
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
const stored = market.thirtyfirst_check;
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
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _rr, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
// as tested: null if this test ran without it (a stored null means it was unset then)
const recentTested = stored ? stored.recent_range_version ?? null : market.recent_range ?? null;
const engineWith = (model_factors, age = ageTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      recent_range: recentTested,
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
for (const f of earlierFiles("thirtyfirst_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "thirtyfirst_listings.csv"))) {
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
const all = fs.existsSync(here + "thirtyfirst_listings.csv") ? load("thirtyfirst_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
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
  console.log("no ads yet: collect model/thirtyfirst_listings.csv first (see the plan above)");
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
const missOf = (rows, k = "d") => r1(median(rows.map((c) => Math.abs(c[k]))));
const share = (rows, k) => r1(rows.filter((c) => c[k]).length / rows.length);

// Rule 1: the age factor
const gain = (rows, k) => (rows.length ? Math.round((missOf(rows, k) - missOf(rows)) * 10) / 10 : null);
const aged = everyday.filter((c) => c.aged);
const leanOf = (rows) => (rows.length ? median(rows.map((c) => c.d)) : null);
const rule1 = {
  ads: aged.length, pages: pagesOf(aged).length, factor: ageTested?.factor ?? null,
  median_miss: missOf(aged), median_miss_without: missOf(aged, "dn"),
  median_lean: r3(leanOf(aged)), median_lean_without: r3(median(aged.map((c) => c.dn))),
  interval_90_gain: boot(aged, (rs) => gain(rs, "dn")), interval_90_lean: boot(aged, leanOf).map(r3),
};
rule1.age_factor_stays = !(rule1.interval_90_gain[1] < 0);
rule1.refit_due = rule1.age_factor_stays && (rule1.interval_90_lean[0] > 0 || rule1.interval_90_lean[1] < 0);
// every older-car test's everyday pre-2015 ads (each counted once, the first test to price it keeping it)
const OLDER = ["fifteenth_listings.csv", "sixteenth_listings.csv", "twentyfifth_listings.csv", "twentysixth_listings.csv"];
const olderAds = [];
{
  const seen = new Set();
  for (const f of OLDER)
    for (const c of fs.existsSync(here + f) ? load(f) : []) {
      if (seen.has(c.key) || c.year >= (ageTested?.before ?? 2015) || collectorCheck(c.make, c.model, c.trim || "")) continue;
      seen.add(c.key);
      if (site.estimate(c.inputs, 0).collector) continue;
      olderAds.push({ ...c, test: f.split("_")[0] });
    }
  for (const c of everyday) if (!seen.has(c.key) && c.year < (ageTested?.before ?? 2015)) olderAds.push({ ...c, test: "thirtyfirst" });
}
if (rule1.refit_due) {
  const all4 = olderAds.map((c) => Math.log(noAge.estimate(c.inputs, 0).estimate / c.price));
  rule1.refit = { ads: all4.length, median_lean_without: r3(median(all4)), factor: r3(Math.exp(-median(all4))) };
}
const ageAfter1 = !rule1.age_factor_stays ? null : rule1.refit ? { ...ageTested, factor: rule1.refit.factor } : ageTested;

// this test's own ads: the range as deployed
const pre = everyday.filter((c) => c.year < (ageTested?.before ?? 2015));
const insideOf = (rows, age) => {
  const eng = engineWith(tested, age);
  return rows.filter((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  });
};
const rangeHere = {
  ads: pre.length,
  deployed_extra_sd: ageTested?.extra_sd ?? 0,
  in_range: share(pre, "inRange"), interval_90: boot(pre, (rs) => share(rs, "inRange")),
};
rangeHere.reset_due = rangeHere.interval_90[1] < 80 || rangeHere.interval_90[0] > 80;

// Rule 2: the older-car range, reset on all five older-car tests' ads (with the age factor as rule 1 leaves it)
// only if this test's share inside clearly misses 80%
const rule2 = { ads: olderAds.length, by_test: Object.fromEntries(OLDER.concat("thirtyfirst_listings.csv").map((f) => [f.split("_")[0], olderAds.filter((c) => c.test === f.split("_")[0]).length])) };
rule2.reset_due = rangeHere.reset_due;
if (ageAfter1) rule2.in_range_as_deployed = r1(insideOf(olderAds, ageAfter1).length / olderAds.length);
if (ageAfter1 && rule2.reset_due) {
  rule2.grid = [];
  for (let i = 0; i <= 60; i++) {
    const x = i / 100, n = insideOf(olderAds, { ...ageAfter1, extra_sd: x }).length;
    rule2.grid.push({ extra_sd: x, in_range: r1(n / olderAds.length) });
    if (n / olderAds.length >= 0.8) {
      rule2.extra_sd = x;
      break;
    }
  }
  // each test's share inside at the new extra sd
  rule2.in_range_by_test = Object.fromEntries(Object.keys(rule2.by_test).map((t) => {
    const rows = olderAds.filter((c) => c.test === t);
    return [t, rows.length ? r1(insideOf(rows, { ...ageAfter1, extra_sd: rule2.extra_sd }).length / rows.length) : null];
  }));
}

// the model corrections on these years, reported only
const touched = pre.filter((c) => c.corrected);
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
  rule_age_factor: rule1,
  recent_range_version: recentTested,
  range_this_test: rangeHere,
  rule_range: rule2,
  model_corrections: corrections,
  by_group: { model_corrected: score(everyday.filter((c) => c.corrected)), not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_years: Object.fromEntries(["2006-07", "2008-09", "2010-11", "2013-14"].map((k) => [k, score(everyday.filter((c) => c.year >= +k.slice(0, 4) && c.year <= +k.slice(0, 4) + 1))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)", newer_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.thirtyfirst_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.thirtyfirst_check");
}
if (process.argv.includes("--apply")) {
  if (!rule1.age_factor_stays) delete market.age_factor;
  else {
    if (rule1.refit)
      market.age_factor = {
        ...market.age_factor,
        factor: rule1.refit.factor,
        from: "refit on the fifteenth, sixteenth, twenty-fifth, twenty-sixth and thirty-first fresh tests (model/thirtyfirst_check.mjs, rule 1)",
        ads: rule1.refit.ads,
        median_lean: rule1.refit.median_lean_without,
        previous: ageTested.factor,
      };
    if (rule2.extra_sd != null) market.age_factor = { ...market.age_factor, extra_sd: rule2.extra_sd, extra_sd_from: "the thirty-first fresh test's rule 2, on all five older-car tests' ads" };
  }
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("market.age_factor:", JSON.stringify(market.age_factor ?? null));
}
