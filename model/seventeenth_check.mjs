// Seventeenth fresh test, written down before any of its ads were collected (Dec 21, 2026, morning).
//
// Why: every fresh test so far priced 2006-2021 cars. Nobody has checked the site on cars newer than its
// 2021 listings, though 2022-2024 cars are a big share of what people value. The model saw no car newer
// than 2021: a 2023 car is priced as a 3-year-old car was in 2021, moved by the index, and the new-price
// table stops at 2017. The same three things could go wrong as for older cars:
// 1. The model corrections were fit on 2015-2020 ads; newer generations may price differently.
// 2. A lean, either way.
// 3. The range, calibrated on older model years.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported as is. The site as it stands (the fourteenth test's corrections; the age factor
//   only touches model years before 2015).
// - The draw (run `node model/seventeenth_check.mjs --draw`; deterministic, seed 20261227): 15 families from
//   NEW_FRAME (the earlier FRAME without families no longer sold by 2022), weighted by 2021 listings, each
//   with one two-year window, 2022-23 or 2023-24, among those it was sold in; and 30 metros from METROS
//   (none used by any earlier search), two per family.
// - Collection and screens exactly as the twelfth: Autotrader, used (not certified), within 100 miles, the
//   heading must be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped,
//   collector cars set aside.
// - Rule 1, corrections on newer cars: on ads of models with a correction, the corrections keep applying
//   to model years after 2021 unless the 90% interval of their gain in typical miss (miss without the
//   model correction minus with it) lies wholly below zero. Then they apply through 2021 only.
// - Rule 2, lean (with rule 1's outcome applied): if the 90% interval of the median lean, log(estimate /
//   asking price), excludes zero and the median is at least 5% either way, model years after 2021 get a
//   factor of exp(-median lean), fit on these ads. This test is then spent for the lean.
// - Rule 3, range (with rules 1 and 2 applied): if the share of asking prices inside the range is under 80%
//   and its 90% interval lies wholly below 80%, model years after 2021 get an extra sd, added in
//   quadrature, at the smallest 0.01 step that puts 80% of these ads inside. This test is then spent for
//   the range. A range that holds more than 80% is reported, not narrowed.
// - The paste step is reported, not changed.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs), priced and
//   pasted as deployed.
//
//   node model/seventeenth_check.mjs --draw     (prints the draw)
//   node model/seventeenth_check.mjs            (prints the scores)
//   node model/seventeenth_check.mjs --write    (also stores them in public/data/market.json as seventeenth_check)
//   node model/seventeenth_check.mjs --apply    (carries out rules 2 and 3 in market.new_factor; run once,
//                                                after the result was reported)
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
// newer years: families no longer sold by 2022 left out; last model years sold set where they fall in 2022-2024
const GONE = ["ford|focus", "ford|fusion", "chevrolet|impala", "dodge|grand caravan", "chevrolet|cruze", "chrysler|town country", "ford|taurus", "kia|optima",
  "chrysler|200", "jeep|patriot", "dodge|journey", "cadillac|cts", "cadillac|srx", "honda|fit", "buick|lacrosse", "ford|fiesta"];
const NEW_LAST = {
  "toyota|avalon": 2022, "volkswagen|passat": 2022, "hyundai|accent": 2022, "chrysler|300": 2023, "dodge|charger": 2023, "dodge|challenger": 2023,
  "nissan|maxima": 2023, "jeep|cherokee": 2023,
};
const NEW_FRAME = Object.fromEntries(Object.entries(FRAME).filter(([k]) => !GONE.includes(k)).map(([k, [n]]) => [k, [n, 2022, NEW_LAST[k] ?? 2024]]));
// none used by any earlier search
const METROS = [
  ["Hammond", "la", "70401"], ["Nacogdoches", "tx", "75961"], ["Ponca City", "ok", "74601"], ["Hays", "ks", "67601"], ["Williston", "nd", "58801"],
  ["Willmar", "mn", "56201"], ["Fort Dodge", "ia", "50501"], ["Rolla", "mo", "65401"], ["Harrison", "ar", "72601"], ["Dyersburg", "tn", "38024"],
  ["Pikeville", "ky", "41501"], ["Beckley", "wv", "25801"], ["Kinston", "nc", "28501"], ["Georgetown", "sc", "29440"], ["Thomasville", "ga", "31792"],
  ["Leesburg", "fl", "34748"], ["Cullman", "al", "35055"], ["Price", "ut", "84501"], ["Sheridan", "wy", "82801"], ["Grants Pass", "or", "97526"],
  ["Port Angeles", "wa", "98362"], ["Hollister", "ca", "95023"], ["Gallup", "nm", "87301"], ["Sterling", "co", "80751"], ["Kankakee", "il", "60901"],
  ["Marion", "oh", "43302"], ["Vincennes", "in", "47591"], ["Big Rapids", "mi", "49307"], ["Fond du Lac", "wi", "54935"], ["Pottsville", "pa", "17901"],
  ["Oneonta", "ny", "13820"], ["Torrington", "ct", "06790"],
];
function draw() {
  let s = 20261227 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(NEW_FRAME).map(([k, [n, first, last]]) => ({ k, n, first, last }));
  const picks = [];
  while (picks.length < 15) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    // the two-year windows with at least one model year the family was sold in
    const years = [2022, 2023].filter((y) => y + 1 >= p.first && y <= p.last);
    picks.push({ key: p.k, year: years[Math.floor(rand() * years.length)] });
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
const stored = market.seventeenth_check;
const tested = stored?.model_factors_version ? Object.fromEntries(Object.entries(stored.model_factors_version).map(([k, v]) => [k, { ...v }])) : market.model_factors;
const testedMake = stored?.make_factors_version
  ? Object.fromEntries(Object.entries(stored.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const paste = stored?.paste_version ?? market.paste;
const factorSd = stored?.factor_sd_version ?? market.factor_sd;
// as tested: with the age factor (it only touches model years before 2015), without the newer-car factor its
// own rule 2 may add (market.new_factor)
const ageTested = stored?.age_factor_version ?? market.age_factor;
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market; // and before market.newer
const engineWith = (model_factors, extraSd = 0) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      factor_sd: Math.hypot(factorSd, extraSd),
      make_factors: testedMake,
      ...(ageTested ? { age_factor: ageTested } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v, ...(v.range_sd != null ? { range_sd: Math.hypot(v.range_sd, extraSd) } : {}) }])) } : {}),
    })
  );
const site = engineWith(tested), noModel = engineWith(null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("seventeenth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "seventeenth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const all = fs.existsSync(here + "seventeenth_listings.csv")
  ? fs.readFileSync(here + "seventeenth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      return { make, model, trim, year: +year, price: +price, city, inputs, page: `${make} ${model} · ${city}`, repeat: earlier.has([make, model, year, miles, price].join("|").toLowerCase()) };
    })
  : [];
const fresh = all.filter((c) => !c.repeat);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0);
  Object.assign(c, {
    r, nm,
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dm: Math.log(nm.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    inNoModel: c.price >= nm.low && c.price <= nm.high,
    half: Math.log(r.high / r.low) / 2,
    corrected: !!r.market?.model,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
if (!everyday.length) {
  console.log("no ads yet: collect model/seventeenth_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 27;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => r1(median(rows.map((c) => Math.abs(c[k]))));
const share = (rows, k) => r1(rows.filter((c) => c[k]).length / rows.length);

// Rule 1: the corrections on newer model years
const corr = everyday.filter((c) => c.corrected);
const gain = (rows) => (rows.length ? Math.round((missOf(rows, "dm") - missOf(rows)) * 10) / 10 : null);
const rule1 = corr.length
  ? { ads: corr.length, pages: pagesOf(corr).length, median_miss: missOf(corr), median_miss_no_model: missOf(corr, "dm"), interval_90_gain: boot(corr, gain) }
  : { ads: 0 };
rule1.corrections_stay = !(rule1.ads && rule1.interval_90_gain[1] < 0);
// rule 1's outcome applied: the estimate (and range) the site would give these cars
const after1 = (c) => (rule1.corrections_stay ? c.r : c.nm);
for (const c of everyday) c.d1 = Math.log(after1(c).estimate / c.price);

// Rule 2: a lean on older cars
const lean = (rows) => median(rows.map((c) => c.d1));
const rule2 = { ads: everyday.length, median_lean: r3(lean(everyday)), interval_90: boot(everyday, lean).map(r3) };
rule2.age_factor = rule2.interval_90[0] * rule2.interval_90[1] > 0 && Math.abs(rule2.median_lean) >= 0.05 ? r3(Math.exp(-rule2.median_lean)) : null;
const f2 = rule2.age_factor ?? 1;

// Rule 3: the range on older cars, with rules 1 and 2 applied
const inAfter = (c, extra) => {
  const e = extra ? (rule1.corrections_stay ? engineWith(tested, extra) : engineWith(null, extra)) : null;
  const r = e ? e.estimate(c.inputs, 0) : after1(c);
  return c.price >= r.low * f2 && c.price <= r.high * f2;
};
for (const c of everyday) c.in3 = inAfter(c, 0);
const rule3 = { ads: everyday.length, in_range: share(everyday, "in3"), interval_90: boot(everyday, (rs) => share(rs, "in3")) };
rule3.widen = rule3.in_range < 80 && rule3.interval_90[1] < 80;
if (rule3.widen) {
  rule3.grid = [];
  for (let i = 1; i <= 60; i++) {
    const x = i / 100, eng = rule1.corrections_stay ? engineWith(tested, x) : engineWith(null, x);
    const inside = everyday.filter((c) => {
      const r = eng.estimate(c.inputs, 0);
      return c.price >= r.low * f2 && c.price <= r.high * f2;
    }).length;
    rule3.grid.push({ extra_sd: x, in_range: r1(inside / everyday.length) });
    if (inside / everyday.length >= 0.8) {
      rule3.extra_sd = x;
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
    ? { cars: rows.length, bias: r1(median(rows.map((c) => c.d))), median_miss: missOf(rows), median_miss_no_model: missOf(rows, "dm"), in_range: share(rows, "inRange"), mean_half_width: r1(rows.reduce((a, c) => a + c.half, 0) / rows.length) }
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
  factor_sd_version: factorSd,
  age_factor_version: ageTested,
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: { ...score(everyday), interval_90: { median_miss: boot(everyday, (rs) => missOf(rs)), in_range: boot(everyday, (rs) => share(rs, "inRange")) } },
  rule_corrections_newer: rule1,
  rule_lean: rule2,
  rule_range: rule3,
  by_group: { model_corrected: score(corr), not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_years: Object.fromEntries(["2022", "2023", "2024"].map((k) => [k, score(everyday.filter((c) => c.year === +k))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.seventeenth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.seventeenth_check");
}
if (process.argv.includes("--apply")) {
  // rules 2 and 3: a factor and an extra range sd for model years after 2021 (estimator.js, newFactor)
  if (rule2.age_factor || rule3.extra_sd)
    market.new_factor = {
      after: 2021,
      factor: rule2.age_factor ?? 1,
      ...(rule3.extra_sd ? { extra_sd: rule3.extra_sd } : {}),
      viewed: "Dec 2026",
      from: "the seventeenth fresh test (model/seventeenth_check.mjs, rules 2 and 3)",
      ads: rule2.ads,
      pages: out.pages,
      median_lean: rule2.median_lean,
      interval_90: rule2.interval_90,
    };
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("market.new_factor:", JSON.stringify(market.new_factor ?? null));
}
