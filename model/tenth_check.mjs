// Tenth fresh test, written down before any of its ads were collected (Dec 20, 2026, near midnight).
//
// Why: the pooled headline on the home page (889 ads, 13.7%) comes from six tests that each picked models
// no earlier check had used, priced as the site stood that day, mostly before the make and model
// corrections. The seventh, eighth and ninth tests picked models on purpose. None of them says how the
// site does today on the cars people are likely to type in. This one draws them at random.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported as is.
// - The draw (run `node model/tenth_check.mjs --draw`; it's deterministic): 15 model families drawn
//   without replacement, with probability proportional to how many 2021 listings they have in our
//   training data, from the FRAME below (every model with 200 or more listings, trim-named duplicates
//   merged into their family, "other"/"unknown" and four models not sold as that car after 2014
//   left out). For each, a first model year Y drawn uniformly from the years where Y and Y+1 were both
//   sold, within 2015-2020 (so 2015-16 up to 2019-20). Then 30 metros drawn from METROS (none used by any
//   earlier search), two per model in draw order. Seed 20261220.
// - Same collection as the Autotrader tests: dealer ads, model years Y and Y+1, within 100 miles of the
//   metro's ZIP, in the page's order, up to 12 a page; ads with no price, mileage or distance skipped;
//   "Used" ads only; the heading must be exactly the year and the model (no other model or variant in the
//   heading); a trim line starting with a digit left blank; an ad seen on an earlier page of this test
//   counted once; the metro's state used. If Autotrader's address for a model lands on a page for the
//   whole make, the model's own address is looked up and used.
// - Scored as before: typical miss and share inside the range for the site as deployed (with its make and
//   model corrections), without the model corrections, and with neither; page-bootstrap 90% intervals;
//   models with a model correction and without one, separately; the paste step.
// - No keep-or-drop rule: this test measures. It is not selected, so it joins the pooled headline
//   (model/fresh_pooled.mjs), priced as deployed when it ran.
//
//   node model/tenth_check.mjs --draw     (prints the draw)
//   node model/tenth_check.mjs            (prints the scores)
//   node model/tenth_check.mjs --write    (also stores them in public/data/market.json as tenth_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";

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
// none used by an earlier search
const METROS = [
  ["Odessa", "tx", "79761"], ["Monroe", "la", "71201"], ["Port St. Lucie", "fl", "34952"], ["Johnson City", "tn", "37601"], ["Santa Barbara", "ca", "93101"],
  ["San Luis Obispo", "ca", "93401"], ["Chico", "ca", "95926"], ["St. George", "ut", "84770"], ["Huntington", "wv", "25701"], ["Morgantown", "wv", "26505"],
  ["Williamsport", "pa", "17701"], ["Florence", "sc", "29501"], ["Rock Hill", "sc", "29730"], ["Rocky Mount", "nc", "27804"], ["Tuscaloosa", "al", "35401"],
  ["Meridian", "ms", "39301"], ["Paducah", "ky", "42001"], ["Owensboro", "ky", "42301"], ["Bloomington", "in", "47401"], ["Muncie", "in", "47302"],
  ["Lima", "oh", "45801"], ["Zanesville", "oh", "43701"], ["St. Cloud", "mn", "56301"], ["Mankato", "mn", "56001"], ["Sioux City", "ia", "51101"],
  ["Dubuque", "ia", "52001"], ["Ames", "ia", "50010"], ["Salina", "ks", "67401"], ["Kearney", "ne", "68847"], ["Twin Falls", "id", "83301"],
  ["Idaho Falls", "id", "83402"], ["Wenatchee", "wa", "98801"], ["Prescott", "az", "86301"], ["Flagstaff", "az", "86001"], ["Yuma", "az", "85364"],
  ["Farmington", "nm", "87401"], ["Coeur d'Alene", "id", "83814"],
];
function draw() {
  let s = 20261220 >>> 0;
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
// the corrections in force when this test ran
const tested = market.tenth_check?.model_factors_version
  ? Object.fromEntries(Object.entries(market.tenth_check.model_factors_version).map(([k, v]) => [k, typeof v === "number" ? { factor: v } : { ...v }]))
  : market.model_factors;
const testedMake = market.tenth_check?.make_factors_version
  ? Object.fromEntries(Object.entries(market.tenth_check.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const { model_factors: _mdl, make_factors: _mk, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const site = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake, model_factors: tested }));
const noModel = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake }));
const neither = fast(new Estimator(main, meta, ret, msrp, base));

const cars = fs.readFileSync(here + "tenth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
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
  const r = site.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0), o = neither.estimate(c.inputs, 0);
  Object.assign(c, {
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dm: Math.log(nm.estimate / c.price),
    d0: Math.log(o.estimate / c.price),
    inRange: inside(c, r),
    inNoModel: inside(c, nm),
    inNeither: inside(c, o),
    corrected: !!r.market?.model,
    collector: !!r.collector,
  });
}
const everyday = cars.filter((c) => !c.collector);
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
    median_miss_no_model: r1(median(rows.map((c) => Math.abs(c.dm)))),
    median_miss_neither: r1(median(rows.map((c) => Math.abs(c.d0)))),
    in_range: r1(rows.filter((c) => c.inRange).length / rows.length),
    in_range_no_model: r1(rows.filter((c) => c.inNoModel).length / rows.length),
    in_range_neither: r1(rows.filter((c) => c.inNeither).length / rows.length),
  };
}
function pastedScore(rows) {
  const p = rows.filter((c) => c.pasted);
  return { cars: p.length, median_miss: p.length ? r1(median(p.map((c) => Math.abs(c.pasted.d)))) : null, median_miss_before: p.length ? r1(median(p.map((c) => Math.abs(c.d)))) : null, in_range: p.length ? r1(p.filter((c) => c.pasted.inRange).length / p.length) : null };
}
function interval(rows) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 23;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [], gainModel = [], gainBoth = [];
  for (let b = 0; b < 2000; b++) {
    const s = score(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat());
    miss.push(s.median_miss), inR.push(s.in_range);
    gainModel.push(Math.round((s.median_miss_no_model - s.median_miss) * 10) / 10);
    gainBoth.push(Math.round((s.median_miss_neither - s.median_miss) * 10) / 10);
  }
  const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
  return { median_miss: [q(miss, 0.05), q(miss, 0.95)], in_range: [q(inR, 0.05), q(inR, 0.95)], miss_lowered_by_model: [q(gainModel, 0.05), q(gainModel, 0.95)], miss_lowered_by_both: [q(gainBoth, 0.05), q(gainBoth, 0.95)] };
}
for (const p of new Set(cars.map((c) => c.page))) {
  const rs = cars.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(36), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " no model", String(s.median_miss_no_model).padStart(5), " neither", String(s.median_miss_neither).padStart(5), " in", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.factor])),
  make_factors_version: Object.fromEntries(Object.entries(testedMake || {}).map(([k, v]) => [k, v.factor])),
  pages: new Set(cars.map((c) => c.page)).size,
  models: new Set(cars.map((c) => `${c.make} ${c.model}`)).size,
  collector_flagged: cars.length - everyday.length,
  result: { ...score(everyday), interval_90: interval(everyday) },
  by_group: { model_corrected: score(everyday.filter((c) => c.corrected)), not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore(everyday),
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.tenth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.tenth_check");
}
