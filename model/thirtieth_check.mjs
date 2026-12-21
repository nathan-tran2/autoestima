// Thirtieth fresh test, written down before any of its ads were collected (Dec 21, 2026, late morning).
//
// Why: on the twenty-ninth test's 2020-21 cars the model corrections, fit mostly on older years of each model,
// made the estimates worse: 12.2% typical miss with them against 8.8% without (gain interval -6.0 to 1.1
// points). The twenty-eighth test's few 2020-21 cars said the same, the twenty-seventh's the opposite. The
// twenty-third test found the same for 2022 and newer, and the main corrections stopped at 2021. This test
// settles it for 2020-21 on a new random draw.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is.
// - The draw (run `node model/thirtieth_check.mjs --draw`; deterministic, seed 20261240): 20 families from
//   FRAME sold in 2020 or 2021, weighted by 2021 listings, all in 2020-21, leaving out families any earlier
//   random draw priced in a window touching 2019-22 (the tenth to fourteenth and twenty-seventh to
//   twenty-ninth tests); and 40 metros from METROS (none used or listed by any earlier search), two per family.
// - Collection and screens exactly as the twenty-ninth.
// - Scored with the site as deployed (the 2020-21 extra range sd 0.11 included), against the same with no
//   model corrections.
// - Rule 1, the main corrections on 2020-21: they keep applying unless the 90% interval of their gain in
//   typical miss (miss without them minus with them), on this test's ads they touch, lies wholly below zero;
//   then they stop at 2019 (market.newer.main_until = 2019), as they stop at 2021 for newer cars.
// - Rule 2, only if rule 1 stops them: the 2020-21 extra range sd is reset to the smallest 0.01 step from 0
//   that puts 80% of the twenty-seventh to thirtieth tests' 2020-21 ads inside, priced without the
//   corrections; their range then falls back to the uncorrected one, which is wider. If rule 1 keeps them,
//   this test's share inside is reported as the out-of-sample check of the twenty-ninth's rule.
// - Reported, not ruled on: the typical miss, the lean, each model, the paste step, the same gain on all four
//   tests' 2020-21 ads.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/thirtieth_check.mjs --draw     (prints the draw)
//   node model/thirtieth_check.mjs            (prints the scores)
//   node model/thirtieth_check.mjs --write    (also stores them in public/data/market.json as thirtieth_check)
//   node model/thirtieth_check.mjs --apply    (carries out rules 1 and 2; run once, after the result was reported)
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
// earlier random draws of 2015-21 cars (the tenth to fourteenth and twenty-seventh to twenty-ninth tests): first model year of each window
const EARLIER = {"jeep|wrangler":  [2019, 2015, 2017], "ram|2500":  [2017, 2020], "honda|accord":  [2016, 2018], "kia|optima":  [2016, 2019], "ford|mustang":  [2016, 2020], "ford|explorer":  [2017, 2015, 2019], "gmc|acadia":  [2019], "toyota|tundra":  [2016, 2020], "kia|soul":  [2017, 2015, 2019], "honda|cr-v":  [2016, 2019], "ford|f-150":  [2016, 2018, 2020], "toyota|rav4":  [2019, 2016], "gmc|sierra 1500":  [2019, 2017], "audi|q5":  [2019], "volkswagen|jetta":  [2015, 2020], "chevrolet|silverado 2500hd":  [2018, 2015, 2020], "toyota|highlander":  [2019], "chevrolet|silverado 1500":  [2017, 2019, 2015], "chevrolet|impala":  [2015, 2017, 2020], "toyota|prius":  [2018, 2016], "ford|focus":  [2016], "subaru|outback":  [2015, 2018], "audi|a4":  [2018], "ram|3500":  [2017], "ford|expedition":  [2019, 2016], "honda|odyssey":  [2019, 2016], "hyundai|elantra":  [2018], "dodge|challenger":  [2019], "jeep|cherokee":  [2018, 2015], "chevrolet|cruze":  [2017, 2015], "ford|f-250":  [2018, 2020], "jeep|grand cherokee":  [2016, 2018], "volkswagen|passat":  [2017, 2020], "nissan|rogue":  [2018], "chevrolet|tahoe":  [2016, 2018], "ram|1500":  [2019, 2016], "ford|f-350":  [2019], "cadillac|srx":  [2015], "lexus|gs 350":  [2018], "volkswagen|cc":  [2015], "nissan|leaf":  [2015], "toyota|yaris":  [2017], "buick|verano":  [2015], "subaru|wrx":  [2015], "buick|lacrosse":  [2016, 2018], "cadillac|ats":  [2018], "volkswagen|beetle":  [2018], "cadillac|xts":  [2017], "lincoln|mkx":  [2015], "chevrolet|silverado 3500hd":  [2017], "nissan|juke":  [2015], "bmw|x3":  [2018, 2020], "dodge|grand caravan":  [2015], "toyota|camry":  [2019, 2017], "kia|sportage":  [2017, 2020], "honda|pilot":  [2017], "acura|mdx":  [2015, 2020], "ford|fusion":  [2015, 2018], "kia|sorento":  [2018, 2016], "dodge|journey":  [2017, 2019], "nissan|murano":  [2020], "ford|edge":  [2018], "honda|fit":  [2016], "nissan|maxima":  [2020], "ford|escape":  [2016, 2020], "mercedes-benz|c-class":  [2017, 2020], "toyota|corolla":  [2016, 2020], "ford|fiesta":  [2016], "chevrolet|colorado":  [2020], "nissan|titan":  [2020], "lexus|rx 350":  [2020], "hyundai|sonata":  [2016], "toyota|tacoma":  [2018], "hyundai|accent":  [2017], "jeep|patriot":  [2015], "chevrolet|corvette":  [2017], "nissan|altima":  [2019], "chevrolet|malibu":  [2017, 2020], "ford|ranger":  [2019], "honda|civic":  [2018], "jeep|compass":  [2020], "mazda|mazda3":  [2020], "buick|enclave":  [2020], "chevrolet|camaro":  [2020], "subaru|impreza":  [2020], "chrysler|300":  [2020], "dodge|charger":  [2020], "toyota|sienna":  [2020], "gmc|sierra 2500hd":  [2020]};
// none used or listed by any earlier search
const METROS = [
  ["Boerne", "tx", "78006"], ["Gatesville", "tx", "76528"], ["Mexia", "tx", "76667"], ["Anadarko", "ok", "73005"], ["Atoka", "ok", "74525"],
  ["Wellington", "ks", "67152"], ["Clay Center", "ks", "67432"], ["Nebraska City", "ne", "68410"], ["Grinnell", "ia", "50112"], ["Algona", "ia", "50511"],
  ["Maquoketa", "ia", "52060"], ["Cloquet", "mn", "55720"], ["Montevideo", "mn", "56265"], ["Richland Center", "wi", "53581"], ["Ladysmith", "wi", "54848"],
  ["Allegan", "mi", "49010"], ["Cheboygan", "mi", "49721"], ["Rensselaer", "in", "47978"], ["Tell City", "in", "47586"], ["Carmi", "il", "62821"],
  ["Jerseyville", "il", "62052"], ["Millersburg", "oh", "44654"], ["Bellefontaine", "oh", "43311"], ["Tyrone", "pa", "16686"], ["Hanover", "pa", "17331"],
  ["Penn Yan", "ny", "14527"], ["Lowville", "ny", "13367"], ["Ware", "ma", "01082"], ["Dover-Foxcroft", "me", "04426"], ["Chase City", "va", "23924"],
  ["Oak Hill", "wv", "25901"], ["Siler City", "nc", "27344"], ["Mount Airy", "nc", "27030"], ["Kingstree", "sc", "29556"], ["Cairo", "ga", "39828"],
  ["Lake Placid", "fl", "33852"], ["Clanton", "al", "35045"], ["Pontotoc", "ms", "38863"], ["Waverly", "tn", "37185"], ["Harlan", "ky", "40831"],
  ["De Queen", "ar", "71832"], ["Ville Platte", "la", "70586"], ["Espanola", "nm", "87532"], ["Benson", "az", "85602"], ["Monte Vista", "co", "81144"],
  ["Nephi", "ut", "84648"], ["Lovelock", "nv", "89419"], ["Seaside", "or", "97138"], ["Ephrata", "wa", "98823"], ["Payette", "id", "83661"],
  ["Hardin", "mt", "59034"], ["Wheatland", "wy", "82201"], ["Redfield", "sd", "57469"], ["Rugby", "nd", "58368"],
];
function draw() {
  let s = 20261240 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // families sold in 2020 or 2021, none an earlier random draw priced in a window touching 2019-22
  const left = Object.entries(FRAME)
    .map(([k, [n, first = 2015, last = 2021]]) => ({ k, n, first, last }))
    .filter((p) => p.last >= 2020 && p.first <= 2021 && !(EARLIER[p.k] || []).some((e) => e + 1 >= 2019 && e <= 2022));
  const picks = [];
  while (picks.length < 20) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    picks.push({ key: p.k, year: 2020 });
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
const stored = market.thirtieth_check;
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
const engineWith = (model_factors, age = ageTested, recent = undefined) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      recent_range: recent === undefined ? recentTested : recent,
      factor_sd: factorSd,
      make_factors: testedMake,
      reborn: rebornTested,
      new_factor: newTested,
      newer: newerTested,
      ...(age ? { age_factor: age } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v }])) } : {}),
    })
  );
// as tested: null if this test ran without it (a stored null means it was unset then)
const recentTested = stored ? stored.recent_range_version ?? null : market.recent_range ?? null;
const site = engineWith(tested), noAge = engineWith(tested, null), noModel = engineWith(null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("thirtieth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "thirtieth_listings.csv"))) {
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
const all = fs.existsSync(here + "thirtieth_listings.csv") ? load("thirtieth_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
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
  console.log("no ads yet: collect model/thirtieth_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 40;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => r1(median(rows.map((c) => Math.abs(c[k]))));
const share = (rows, k) => r1(rows.filter((c) => c[k]).length / rows.length);

const gain = (rows, k) => (rows.length ? Math.round((missOf(rows, k) - missOf(rows)) * 10) / 10 : null);
const untouched = everyday.filter((c) => !c.corrected);
const leanScore = { ads: everyday.length, median_lean: r3(median(everyday.map((c) => c.d))), interval_90: boot(everyday, (rs) => median(rs.map((c) => c.d))).map(r3) };

// Rule 1: the main corrections on 2020-21
const recent = everyday.filter((c) => c.year >= 2020 && c.year <= 2021);
const touched = recent.filter((c) => c.corrected);
const rule1 = { ads: touched.length, pages: pagesOf(touched).length, median_miss: missOf(touched), median_miss_without: missOf(touched, "dm"), interval_90_gain: touched.length ? boot(touched, (rs) => gain(rs, "dm")) : null };
rule1.stop_at_2019 = !!rule1.interval_90_gain && rule1.interval_90_gain[1] < 0;

// the 2020-21 ads of the twenty-seventh to thirtieth tests, each counted once
const RECENT_FILES = ["twentyseventh_listings.csv", "twentyeighth_listings.csv", "twentyninth_listings.csv"];
const pooledRecent = [];
{
  const seen = new Set();
  for (const f of RECENT_FILES)
    for (const c of fs.existsSync(here + f) ? load(f) : []) {
      if (seen.has(c.key) || c.year < 2020 || c.year > 2021 || collectorCheck(c.make, c.model, c.trim || "")) continue;
      seen.add(c.key);
      if (site.estimate(c.inputs, 0).collector) continue;
      pooledRecent.push({ ...c, test: f.split("_")[0] });
    }
  for (const c of recent) if (!seen.has(c.key)) pooledRecent.push({ ...c, test: "thirtieth" });
}
for (const c of pooledRecent) {
  const r = site.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0);
  Object.assign(c, { d: Math.log(r.estimate / c.price), dm: Math.log(nm.estimate / c.price), corrected: !!r.market?.model });
}
const pooledTouched = pooledRecent.filter((c) => c.corrected);
rule1.all_four = { ads: pooledTouched.length, by_test: Object.fromEntries(["twentyseventh", "twentyeighth", "twentyninth", "thirtieth"].map((t) => [t, pooledTouched.filter((c) => c.test === t).length])), median_miss: missOf(pooledTouched), median_miss_without: missOf(pooledTouched, "dm"), interval_90_gain: pooledTouched.length ? boot(pooledTouched, (rs) => gain(rs, "dm")) : null };

// Rule 2: the 2020-21 range, reset only if rule 1 stops the corrections; else this test's share inside, reported
const rule2 = { ads: recent.length, extra_sd: recentTested?.extra_sd ?? null, in_range: share(recent, "inRange"), interval_90: boot(recent, (rs) => share(rs, "inRange")) };
const insideShare = (rows, extra, model_factors) => {
  const eng = engineWith(model_factors, ageTested, extra ? { from: 2020, until: 2021, extra_sd: extra } : null);
  return rows.filter((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  }).length / rows.length;
};
if (rule1.stop_at_2019) {
  // priced without the corrections for 2020-21 (they'd stop there): the engine with none, for these years only
  rule2.grid = [];
  for (let i = 0; i <= 60; i++) {
    const x = i / 100, sh = insideShare(pooledRecent, x, null);
    rule2.grid.push({ extra_sd: x, in_range: r1(sh) });
    if (sh >= 0.8) {
      rule2.new_extra_sd = x;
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
  rule_corrections_2020_21: rule1,
  rule_recent_range: rule2,
  recent_range_version: recentTested,
  by_group: { model_corrected: score(touched), not_corrected: score(untouched) },
  by_years: Object.fromEntries([2015, 2016, 2017, 2018, 2019, 2020, 2021].map((y) => [y, score(everyday.filter((c) => c.year === y))]).filter(([, v]) => v)),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)", newer_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.thirtieth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.thirtieth_check");
}
if (process.argv.includes("--apply")) {
  if (rule1.stop_at_2019) {
    market.newer = { ...market.newer, main_until: 2019, main_until_from: "the thirtieth fresh test's rule 1 (model/thirtieth_check.mjs)" };
    if (rule2.new_extra_sd != null) market.recent_range = { ...market.recent_range, extra_sd: rule2.new_extra_sd, ads: pooledRecent.length, source: "the thirtieth fresh test's rule 2 (model/thirtieth_check.mjs), on the twenty-seventh to thirtieth tests' 2020-21 ads" };
  }
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("main_until:", market.newer?.main_until, " recent_range:", JSON.stringify(market.recent_range ?? null));
}
