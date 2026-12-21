// Thirty-third fresh test, written down before any of its ads were collected (Dec 21, 2026, early afternoon).
//
// Why: on the thirty-second test's 2024-25 cars our estimates leaned high, +5.2% (90% interval +0.9% to +9.2%),
// with no rule to act on it. The newest years have a factor for this (market.new_factor.factor, 1 since the
// twentieth: the twentieth's and twenty-first's leans didn't clear its bar). This test checks the lean on a new
// draw, with the bar written down first, and checks the range the thirty-second narrowed.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is. The site as it stands (2024+ extra sds 0).
// - The draw (run `node model/thirtythird_check.mjs --draw`; deterministic, seed 20261243): 15 families from
//   the twenty-fourth test's frame still sold in 2024 (NEWEST) that the twentieth, twenty-first and
//   thirty-second didn't draw, weighted by 2021 listings, all in 2024-25; 30 metros from METROS, drawn as the
//   thirty-second's (none used or listed by any earlier search), two per family.
// - Collection and screens exactly as the thirty-second.
// - Rule 1, the lean: if the 90% interval of the median lean on this test's 2024-25 ads excludes zero and the
//   median is at least 5% either way (the twentieth's bar), model years from 2024 get a factor of
//   exp(-median lean), fit on the thirty-second's and this test's 2024-25 ads together (each once), priced as
//   deployed. Otherwise the factor stays 1.
// - Rule 2, the range (with rule 1's factor): as the thirty-second's rule 1. If the 90% interval of this test's
//   share inside lies wholly below or above 80%, each of the two extra sds is reset for its own group on the
//   twentieth's, twenty-first's, thirty-second's and this test's 2024-25 ads together. Otherwise both stay.
// - The typical miss, the newest-years corrections and the paste step are reported, not ruled on.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/thirtythird_check.mjs --draw     (prints the draw)
//   node model/thirtythird_check.mjs            (prints the scores)
//   node model/thirtythird_check.mjs --write    (also stores them in public/data/market.json as thirtythird_check)
//   node model/thirtythird_check.mjs --apply    (carries out rules 1 and 2; run once, after the result was reported)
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
// the families with a newest-years correction when this was written (market.model_factors keys ending "@2022+")
const NEWER_FAMILIES = ["ram|2500", "kia|soul", "dodge|charger", "kia|forte", "jeep|wrangler", "toyota|sienna", "toyota|tacoma", "honda|accord", "nissan|pathfinder", "dodge|durango", "chevrolet|silverado 1500", "jeep|grand cherokee", "gmc|acadia", "acura|mdx", "ram|3500", "chevrolet|tahoe", "ford|escape", "ford|ranger", "ram|1500", "gmc|sierra 1500", "chevrolet|equinox", "subaru|forester", "nissan|altima", "toyota|camry", "chevrolet|traverse", "nissan|versa", "gmc|sierra 2500hd", "volkswagen|jetta", "honda|civic", "ford|f-250", "toyota|corolla", "ford|mustang", "toyota|tundra", "chevrolet|camaro", "ford|f-150", "mazda|mazda3", "honda|odyssey", "lexus|es 350", "ford|explorer", "bmw|3 series"];
// the twentieth's, twenty-first's and thirty-second's draws (2024-25)
const DRAWN = ["chevrolet|tahoe", "ford|escape", "ford|ranger", "buick|enclave", "ram|1500", "gmc|sierra 1500", "chevrolet|equinox", "subaru|forester",
  "nissan|altima", "toyota|camry", "chevrolet|traverse", "chevrolet|silverado 1500", "nissan|versa", "toyota|tacoma", "gmc|sierra 2500hd",
  "ram|2500", "volkswagen|jetta", "honda|civic", "ford|f-250", "toyota|corolla", "ford|mustang", "toyota|tundra", "chevrolet|camaro", "ford|f-150",
  "mazda|mazda3", "nissan|pathfinder", "honda|odyssey", "lexus|es 350", "ford|explorer", "bmw|3 series",
  "acura|mdx", "hyundai|sonata", "subaru|impreza", "kia|forte", "honda|cr-v", "ford|f-350", "honda|pilot", "mercedes-benz|c-class",
  "chevrolet|corvette", "subaru|outback", "honda|accord", "jeep|wrangler", "hyundai|elantra", "chevrolet|suburban", "mercedes-benz|e-class"];
const LEFT = Object.fromEntries(Object.entries(NEWEST).filter(([k]) => !DRAWN.includes(k)));
// none used or listed by any earlier search
const METROS = [
  ["Yorklyn", "de", "19736"], ["Richland", "mi", "49083"], ["Kaukauna", "wi", "54130"], ["Apache Junction", "az", "85119"], ["Wideman", "ar", "72585"],
  ["Catawba", "va", "24070"], ["Roca", "ne", "68430"], ["Center Point", "ia", "52213"], ["Bridgeville", "pa", "15017"], ["Revere", "mo", "63465"],
  ["Cripple Creek", "co", "80813"], ["Delphia", "ky", "41735"], ["Nanjemoy", "md", "20662"], ["Boulder City", "nv", "89005"], ["Woodleaf", "nc", "27054"],
  ["West Valley City", "ut", "84119"], ["Winter Park", "fl", "32789"], ["Phoenicia", "ny", "12464"], ["Huntley", "il", "60142"], ["Saint James", "la", "70086"],
  ["West Union", "sc", "29696"], ["Prairie Village", "ks", "66208"], ["East Kingston", "nh", "03827"], ["San Dimas", "ca", "91773"], ["Harpersville", "al", "35078"],
  ["Dundas", "mn", "55019"], ["Ashaway", "ri", "02804"], ["Ridgeville", "in", "47380"], ["Argusville", "nd", "58005"], ["Coeur D Alene", "id", "83814"],
  ["Etna", "me", "04434"], ["University Place", "wa", "98467"], ["Beavercreek", "or", "97004"], ["Horn Lake", "ms", "38637"],
];
function draw() {
  let s = 20261243 >>> 0;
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
const stored = market.thirtythird_check;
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
const newerTested = stored?.newer_version ?? market.newer ?? null;
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _rr, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
// as tested: null if this test ran without it (a stored null means it was unset then)
const recentTested = stored ? stored.recent_range_version ?? null : market.recent_range ?? null;
const engineWith = (model_factors, newF = newTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
      recent_range: recentTested,
      factor_sd: factorSd,
      make_factors: testedMake,
      reborn: rebornTested,
      new_factor: newF,
      newer: newerTested,
      ...(ageTested ? { age_factor: ageTested } : {}),
      ...(model_factors ? { model_factors: Object.fromEntries(Object.entries(model_factors).map(([k, v]) => [k, { ...v }])) } : {}),
    })
  );
const site = engineWith(tested), noModel = engineWith(null);

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("thirtythird_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "thirtythird_listings.csv"))) {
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
const all = fs.existsSync(here + "thirtythird_listings.csv") ? load("thirtythird_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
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
    newer: !!site.modelFactorFor(site.row(c.inputs))?.newer_from,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
if (!everyday.length) {
  console.log("no ads yet: collect model/thirtythird_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 43;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => r1(median(rows.map((c) => Math.abs(c[k]))));
const share = (rows, k) => r1(rows.filter((c) => c[k]).length / rows.length);

// the lean, reported
for (const c of everyday) c.d1 = c.d;
const lean = (rows) => median(rows.map((c) => c.d1));
const leanScore = { ads: everyday.length, median_lean: r3(lean(everyday)), interval_90: boot(everyday, lean).map(r3) };

const from = newTested?.from ?? 2024;
const newestAds = everyday.filter((c) => c.year >= from);
const loadPool = (files, extra, tag) => {
  const out = [], seen = new Set();
  for (const f of files)
    for (const c of fs.existsSync(here + f) ? load(f) : []) {
      if (seen.has(c.key) || c.year < from || collectorCheck(c.make, c.model, c.trim || "")) continue;
      seen.add(c.key);
      const r = site.estimate(c.inputs, 0);
      if (r.collector) continue;
      out.push({ ...c, test: f.split("_")[0], newer: !!site.modelFactorFor(site.row(c.inputs))?.newer_from, d0: Math.log(r.estimate / c.price) });
    }
  for (const c of extra) if (!seen.has(c.key)) out.push({ ...c, test: tag, d0: c.d });
  return out;
};

// Rule 1: the lean on 2024-25 cars
const leanOf = (rows) => (rows.length ? median(rows.map((c) => c.d)) : null);
const rule1 = { ads: newestAds.length, pages: pagesOf(newestAds).length, factor_deployed: newTested?.factor ?? 1, median_lean: r3(leanOf(newestAds)), interval_90: boot(newestAds, leanOf).map(r3) };
rule1.fit_due = !!rule1.ads && (rule1.interval_90[0] > 0 || rule1.interval_90[1] < 0) && Math.abs(rule1.median_lean) >= 0.05;
if (rule1.fit_due) {
  const pool = loadPool(["thirtysecond_listings.csv"], newestAds, "thirtythird");
  const m = median(pool.map((c) => c.d0));
  rule1.fit = { ads: pool.length, by_test: { thirtysecond: pool.filter((c) => c.test === "thirtysecond").length, thirtythird: pool.filter((c) => c.test === "thirtythird").length }, median_lean: r3(m), factor: r3((newTested?.factor ?? 1) * Math.exp(-m)) };
}
const factorAfter1 = rule1.fit ? rule1.fit.factor : newTested?.factor ?? 1;

// Rule 2: the 2024-25 range, with rule 1's factor
const newWith = (patch) => ({ ...(newTested ?? { from: 2024, factor: 1 }), factor: factorAfter1, ...patch });
const insideWith = (rows, patch) => {
  const eng = engineWith(tested, newWith(patch));
  return rows.map((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  });
};
insideWith(newestAds, {}).forEach((x, i) => (newestAds[i].in2 = x));
const rule2 = { ads: newestAds.length, factor: factorAfter1, extra_sd_deployed: newTested?.extra_sd ?? 0, extra_sd_without_newer_deployed: newTested?.extra_sd_without_newer ?? 0, in_range: share(newestAds, "in2"), interval_90: boot(newestAds, (rs) => share(rs, "in2")) };
rule2.reset = !!rule2.ads && (rule2.interval_90[1] < 80 || rule2.interval_90[0] > 80);
{
  const pool = loadPool(["twentieth_listings.csv", "twentyfirst_listings.csv", "thirtysecond_listings.csv"], newestAds, "thirtythird");
  const groups = { with_newest_correction: ["extra_sd", pool.filter((c) => c.newer)], without: ["extra_sd_without_newer", pool.filter((c) => !c.newer)] };
  rule2.pooled = Object.fromEntries(Object.entries(groups).map(([g, [key, rows]]) => {
    const deployed = newTested?.[key] ?? 0;
    const o = { ads: rows.length, by_test: Object.fromEntries(["twentieth", "twentyfirst", "thirtysecond", "thirtythird"].map((t) => [t, rows.filter((c) => c.test === t).length])), parameter: key, deployed, in_range: rows.length ? r1(insideWith(rows, { [key]: deployed }).filter(Boolean).length / rows.length) : null };
    if (rule2.reset && rows.length) {
      o.grid = [];
      for (let i = 0; i <= 40; i++) {
        const x = i / 100, inside = insideWith(rows, { [key]: x }).filter(Boolean).length;
        o.grid.push({ extra_sd: x, in_range: r1(inside / rows.length) });
        if (inside / rows.length >= 0.8) {
          o.extra_sd = x;
          break;
        }
      }
    }
    return [g, o];
  }));
}
// the newest-years corrections, reported only
const touched = newestAds.filter((c) => c.newer);
const newestCorrections = { ads: touched.length, pages: pagesOf(touched).length, median_miss: touched.length ? missOf(touched) : null, median_miss_without: touched.length ? missOf(touched, "dm") : null, interval_90_gain: touched.length ? boot(touched, (rs) => Math.round((missOf(rs, "dm") - missOf(rs)) * 10) / 10) : null };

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
    ? { cars: rows.length, bias: r1(median(rows.map((c) => c.d))), median_miss: missOf(rows), median_miss_without: missOf(rows, "dm"), in_range: share(rows, "inRange"), mean_half_width: r1(rows.reduce((a, c) => a + c.half, 0) / rows.length) }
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
  newer_version: newerTested,
  recent_range_version: recentTested,
  rule_lean_2024_25: rule1,
  rule_range_2024_25: rule2,
  newest_corrections: newestCorrections,
  lean: leanScore,
  by_group: { newest_corrected: score(everyday.filter((c) => c.newer)), not: score(everyday.filter((c) => !c.newer)) },
  by_years: Object.fromEntries(["2022", "2023", "2024", "2025"].map((k) => [k, score(everyday.filter((c) => c.year === +k))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.thirtythird_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.thirtythird_check");
}
if (process.argv.includes("--apply")) {
  // rule 1: a factor for model years from 2024, only if the lean cleared the bar
  if (rule1.fit) market.new_factor = { ...market.new_factor, factor: rule1.fit.factor, factor_from: "the thirty-third fresh test's rule 1 (model/thirtythird_check.mjs), on the thirty-second and thirty-third tests' 2024-25 ads", factor_ads: rule1.fit.ads, factor_median_lean: rule1.fit.median_lean, factor_previous: rule1.factor_deployed };
  // rule 2: the two 2024-25 extra sds, reset only if this test's share inside clearly missed 80%
  if (rule2.reset) {
    const p = rule2.pooled, src = "the thirty-third fresh test's rule 2 (model/thirtythird_check.mjs), on the twentieth, twenty-first, thirty-second and thirty-third tests' 2024-25 ads";
    market.new_factor = { ...market.new_factor, range_refit_33: { extra_sd_before: market.new_factor.extra_sd, extra_sd_without_newer_before: market.new_factor.extra_sd_without_newer, ads: p.with_newest_correction.ads + p.without.ads, source: src } };
    if (p.with_newest_correction.extra_sd != null) market.new_factor.extra_sd = p.with_newest_correction.extra_sd;
    if (p.without.extra_sd != null) market.new_factor.extra_sd_without_newer = p.without.extra_sd;
  }
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("market.new_factor:", JSON.stringify(market.new_factor ?? null));
}
