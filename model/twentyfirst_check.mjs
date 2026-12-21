// Twenty-first fresh test, written down before any of its ads were collected (Dec 21, 2026, late morning).
//
// Why: the twentieth test's rule widened the range for model years from 2024 (an extra sd of 0.11), set on
// its own 219 ads, the only 2024-25 random draw so far. Does it hold on other models and places? This also
// checks the newest years' lean again, and the corrections as refit with the nineteenth test's ads.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is. The site as it stands (the refit after the nineteenth test, paste n0 5.1, the
//   newest-years range).
// - The draw (run `node model/twentyfirst_check.mjs --draw`; deterministic, seed 20261231): 15 families from
//   the twentieth test's frame (still sold in 2024) it didn't draw, weighted by 2021 listings, all 2024-25;
//   30 metros from METROS (none used or listed by any earlier search), two per family.
// - Collection and screens exactly as the twelfth: Autotrader, used (not certified), within 100 miles, the
//   heading must be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped,
//   collector cars set aside.
// - Rule 1, corrections: they keep applying to these years unless the 90% interval of their gain in typical
//   miss (without the model correction minus with it) lies wholly below zero. Then they apply through 2023.
// - Rule 2, lean (with rule 1's outcome): if the 90% interval of the median lean excludes zero and the median
//   is at least 5% either way, model years from 2024 get a factor of exp(-median lean), fit on these ads.
// - Rule 3, the newest-years range (with rules 1 and 2): if the 90% interval of the share of asks inside the
//   range as deployed lies wholly below 80% or wholly above it, the extra sd is refit on the twentieth's and
//   these ads together, at the smallest 0.01 step from 0 that puts 80% of both inside. Otherwise it stays.
// - The paste step is reported, not changed.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/twentyfirst_check.mjs --draw     (prints the draw)
//   node model/twentyfirst_check.mjs            (prints the scores)
//   node model/twentyfirst_check.mjs --write    (also stores them in public/data/market.json as twentyfirst_check)
//   node model/twentyfirst_check.mjs --apply    (carries out rules 2 and 3 in market.new_factor; run once,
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
// still sold in 2024
const NEWEST = Object.fromEntries(Object.entries(NEW_FRAME).filter(([, [, , last]]) => last >= 2024));
// the twentieth test's families
const TWENTIETH = ["chevrolet|tahoe", "ford|escape", "ford|ranger", "buick|enclave", "ram|1500", "gmc|sierra 1500", "chevrolet|equinox", "subaru|forester",
  "nissan|altima", "toyota|camry", "chevrolet|traverse", "chevrolet|silverado 1500", "nissan|versa", "toyota|tacoma", "gmc|sierra 2500hd"];
const LEFT = Object.fromEntries(Object.entries(NEWEST).filter(([k]) => !TWENTIETH.includes(k)));
// none used or listed by any earlier search
const METROS = [
  ["Alamosa", "co", "81101"], ["Spencer", "ia", "51301"], ["Augusta", "me", "04330"], ["Ely", "nv", "89301"], ["Dumas", "tx", "79029"],
  ["Sterling", "il", "61081"], ["Ottawa", "ks", "66067"], ["Lewiston", "id", "83501"], ["Laconia", "nh", "03246"], ["Bennington", "vt", "05201"],
  ["Uvalde", "tx", "78801"], ["Mount Pleasant", "tx", "75455"], ["Brenham", "tx", "77833"], ["Las Vegas", "nm", "87701"], ["Gunnison", "co", "81230"],
  ["Lamar", "co", "81052"], ["Cody", "wy", "82414"], ["Lewistown", "mt", "59457"], ["Dillon", "mt", "59725"], ["Wahpeton", "nd", "58075"],
  ["Yankton", "sd", "57078"], ["Columbus", "ne", "68601"], ["Hope", "ar", "71801"], ["Americus", "ga", "31709"], ["Palatka", "fl", "32177"],
  ["Farmville", "va", "23901"], ["Glasgow", "ky", "42141"], ["Crossville", "tn", "38555"], ["Mattoon", "il", "61938"], ["Madison", "in", "47250"],
  ["Houghton", "mi", "49931"], ["Marinette", "wi", "54143"], ["Fairmont", "mn", "56031"], ["Decorah", "ia", "52101"], ["Hannibal", "mo", "63401"],
  ["Farmington", "me", "04938"], ["Fallon", "nv", "89406"], ["The Dalles", "or", "97058"], ["Payson", "az", "85541"], ["Richfield", "ut", "84701"],
  ["Seguin", "tx", "78155"], ["Beeville", "tx", "78102"], ["Craig", "co", "81625"], ["Sidney", "ne", "69162"], ["Pratt", "ks", "67124"],
  ["Guymon", "ok", "73942"], ["Batesville", "ar", "72501"], ["Clarksdale", "ms", "38614"], ["Thibodaux", "la", "70301"], ["Live Oak", "fl", "32064"],
  ["Wilkesboro", "nc", "28697"], ["Newberry", "sc", "29108"], ["Galax", "va", "24333"], ["Logan", "wv", "25601"], ["Corbin", "ky", "40701"],
  ["Union City", "tn", "38261"], ["Mount Vernon", "il", "62864"], ["Warsaw", "in", "46580"], ["Cadillac", "mi", "49601"], ["Wisconsin Rapids", "wi", "54494"],
  ["Hibbing", "mn", "55746"], ["Carroll", "ia", "51401"], ["West Plains", "mo", "65775"], ["Lock Haven", "pa", "17745"], ["Massena", "ny", "13662"],
  ["Calais", "me", "04619"], ["Burley", "id", "83318"], ["Ontario", "or", "97914"], ["Aberdeen", "wa", "98520"], ["Crescent City", "ca", "95531"],
  ["Safford", "az", "85546"], ["Ephraim", "ut", "84627"],
];
function draw() {
  let s = 20261231 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(LEFT).map(([k, [n, first, last]]) => ({ k, n, first, last }));
  const picks = [];
  while (picks.length < 15) {
    const tot = left.reduce((a, x) => a + x.n, 0);
    let u = rand() * tot, i = 0;
    while (u >= left[i].n) u -= left[i++].n;
    const [p] = left.splice(i, 1);
    picks.push({ key: p.k, year: 2024 });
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
const stored = market.twentyfirst_check;
const tested = stored?.model_factors_version ? Object.fromEntries(Object.entries(stored.model_factors_version).map(([k, v]) => [k, { ...v }])) : market.model_factors;
const testedMake = stored?.make_factors_version
  ? Object.fromEntries(Object.entries(stored.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const paste = stored?.paste_version ?? market.paste;
const factorSd = stored?.factor_sd_version ?? market.factor_sd;
// as tested: with the age factor (it only touches model years before 2015), the reborn keys, and the
// newest-years setting (market.new_factor) as deployed; rules 2 and 3 vary the last
const ageTested = stored?.age_factor_version ?? market.age_factor;
const rebornTested = stored?.reborn_version ?? market.reborn;
const newTested = stored?.new_factor_version ?? market.new_factor ?? null;
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market; // and before market.newer
const engineWith = (model_factors, newF = newTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      factor_sd: factorSd,
      make_factors: testedMake,
      reborn: rebornTested,
      new_factor: newF,
      ...(ageTested ? { age_factor: ageTested } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v }])) } : {}),
    })
  );
const site = engineWith(tested), noModel = engineWith(null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("twentyfirst_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "twentyfirst_listings.csv" && f !== "twentieth_listings.csv"))) {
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
// the twentieth test's ads, for rule 3 (and, like every earlier test's, for dropping repeats)
const twentiethAds = load("twentieth_listings.csv");
for (const c of twentiethAds) earlier.add(c.key);
const all = fs.existsSync(here + "twentyfirst_listings.csv") ? load("twentyfirst_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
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
  console.log("no ads yet: collect model/twentyfirst_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 31;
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

// Rule 2: a lean on the newest cars
const lean = (rows) => median(rows.map((c) => c.d1));
const rule2 = { ads: everyday.length, median_lean: r3(lean(everyday)), interval_90: boot(everyday, lean).map(r3) };
rule2.new_factor = rule2.interval_90[0] * rule2.interval_90[1] > 0 && Math.abs(rule2.median_lean) >= 0.05 ? r3(Math.exp(-rule2.median_lean)) : null;
const f2 = rule2.new_factor ?? newTested?.factor ?? 1;

// Rule 3: the newest-years range, with rules 1 and 2 applied
const newWith = (extra) => ({ ...(newTested ?? { from: 2024 }), factor: f2, extra_sd: extra });
const insideWith = (rows, extra) => {
  const eng = rule1.corrections_stay ? engineWith(tested, newWith(extra)) : engineWith(null, newWith(extra));
  return rows.map((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  });
};
const deployedExtra = newTested?.extra_sd ?? 0;
insideWith(everyday, deployedExtra).forEach((x, i) => (everyday[i].in3 = x));
const rule3 = { ads: everyday.length, extra_sd_deployed: deployedExtra, in_range: share(everyday, "in3"), interval_90: boot(everyday, (rs) => share(rs, "in3")) };
rule3.refit = rule3.interval_90[1] < 80 || rule3.interval_90[0] > 80;
if (rule3.refit) {
  const twentieth = twentiethAds.map((c) => ({ ...c, collector: !!collectorCheck(c.make, c.model, c.trim || "") })).filter((c) => !c.collector);
  const pool = [...everyday, ...twentieth];
  rule3.ads_both = pool.length;
  rule3.grid = [];
  for (let i = 0; i <= 40; i++) {
    const x = i / 100, inside = insideWith(pool, x).filter(Boolean).length;
    rule3.grid.push({ extra_sd: x, in_range_both: r1(inside / pool.length) });
    if (inside / pool.length >= 0.8) {
      rule3.extra_sd = x;
      rule3.in_range_this_test = r1(insideWith(everyday, x).filter(Boolean).length / everyday.length);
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
  reborn_version: rebornTested,
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: { ...score(everyday), interval_90: { median_miss: boot(everyday, (rs) => missOf(rs)), in_range: boot(everyday, (rs) => share(rs, "inRange")) } },
  new_factor_version: newTested,
  rule_corrections_newest: rule1,
  rule_lean: rule2,
  rule_range: rule3,
  by_group: { model_corrected: score(corr), not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_years: Object.fromEntries(["2024", "2025"].map((k) => [k, score(everyday.filter((c) => c.year === +k))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.twentyfirst_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.twentyfirst_check");
}
if (process.argv.includes("--apply")) {
  // rules 2 and 3: the factor and the extra range sd for model years from 2024 (estimator.js, newFactor)
  if (rule2.new_factor || rule3.extra_sd != null)
    market.new_factor = {
      ...market.new_factor,
      from: 2024,
      factor: rule2.new_factor ?? market.new_factor?.factor ?? 1,
      ...(rule3.extra_sd != null ? { extra_sd: rule3.extra_sd } : {}),
      viewed: "Dec 2026",
      source: "the twentieth and twenty-first fresh tests (model/twentieth_check.mjs, model/twentyfirst_check.mjs)",
      ...(rule3.extra_sd != null ? { range_refit: { ads: rule3.ads_both, extra_sd_before: rule3.extra_sd_deployed } } : {}),
      ...(rule2.new_factor ? { lean: { ads: rule2.ads, median_lean: rule2.median_lean, interval_90: rule2.interval_90 } } : {}),
    };
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("market.new_factor:", JSON.stringify(market.new_factor ?? null));
}
