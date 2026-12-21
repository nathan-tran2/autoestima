// Twenty-fourth fresh test, written down before any of its ads were collected (Dec 21, 2026, morning).
//
// Why: since the seventeenth test, 2022 and newer cars changed a lot: 54 models have their own newest-years
// corrections, every other model's main correction stops at 2021, and 2024+ cars have their own range.
// 2022-23 cars got no range change, though the twenty-second and twenty-third tests found only about 70-75%
// of their asks inside. This is a random draw of 2022-23 cars under all of it.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before the
//   result is reported as is. The site as it stands.
// - The draw (run `node model/twentyfourth_check.mjs --draw`; deterministic, seed 20261234): 15 families
//   from the seventeenth test's frame (NEW_FRAME), weighted by 2021 listings, all in 2022-23; 30 metros from
//   METROS (none used or listed by any earlier search), two per family.
// - Collection and screens exactly as the twelfth: Autotrader, used (not certified), within 100 miles, the
//   heading must be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped,
//   collector cars set aside.
// - Rule 1, the 2022-23 range: if the 90% interval of the share of asks inside the range as deployed lies
//   wholly below or above 80%, model years 2022-23 get an extra sd (market.new_factor.mid), added in
//   quadrature, at the smallest 0.01 step from 0 that puts 80% of these ads inside. Otherwise none.
// - The typical miss, lean and paste step are reported, not ruled on.
// - Unselected within its years, so it joins the pooled headline (model/fresh_pooled.mjs).
//
//   node model/twentyfourth_check.mjs --draw     (prints the draw)
//   node model/twentyfourth_check.mjs            (prints the scores)
//   node model/twentyfourth_check.mjs --write    (also stores them in public/data/market.json as twentyfourth_check)
//   node model/twentyfourth_check.mjs --apply    (carries out rule 1; run once, after the result was reported)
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
const LEFT = NEW_FRAME;
// none used or listed by any earlier search
const METROS = [
  ["Palestine", "il", "62451"], ["Gainesville", "tx", "76240"], ["Weatherford", "tx", "76086"], ["Brady", "tx", "76825"], ["Dalhart", "tx", "79022"],
  ["Tucumcari", "nm", "88401"], ["Truth or Consequences", "nm", "87901"], ["La Junta", "co", "81050"], ["Burlington", "co", "80807"], ["Rawlins", "wy", "82301"],
  ["Thermopolis", "wy", "82443"], ["Shelby", "mt", "59474"], ["Wolf Point", "mt", "59201"], ["Watford City", "nd", "58854"], ["Winner", "sd", "57580"],
  ["Sisseton", "sd", "57262"], ["Alliance", "ne", "69301"], ["Broken Bow", "ne", "68822"], ["Colby", "ks", "67701"], ["Independence", "ks", "67301"],
  ["Okmulgee", "ok", "74447"], ["Elk City", "ok", "73644"], ["Paragould", "ar", "72450"], ["Camden", "ar", "71701"], ["DeRidder", "la", "70634"],
  ["Bogalusa", "la", "70427"], ["Grenada", "ms", "38901"], ["McComb", "ms", "39648"], ["Monroeville", "al", "36460"], ["Cordele", "ga", "31015"],
  ["Jesup", "ga", "31545"], ["Chipley", "fl", "32428"], ["Arcadia", "fl", "34266"], ["Henderson", "nc", "27536"], ["Morganton", "nc", "28655"],
  ["Bennettsville", "sc", "29512"], ["Abbeville", "sc", "29620"], ["Big Stone Gap", "va", "24219"], ["Keyser", "wv", "26726"], ["Summersville", "wv", "26651"],
  ["Hopkinsville", "ky", "42240"], ["Paris", "tn", "38242"], ["Lawrenceburg", "tn", "38464"], ["Jacksonville", "il", "62650"], ["Dixon", "il", "61021"],
  ["Washington", "in", "47501"], ["Plymouth", "in", "46563"], ["Sault Ste. Marie", "mi", "49783"], ["Gaylord", "mi", "49735"], ["Ashland", "wi", "54806"],
  ["Baraboo", "wi", "53913"], ["Grand Rapids", "mn", "55744"], ["Morris", "mn", "56267"], ["Creston", "ia", "50801"], ["Marshall", "mo", "65340"],
  ["Athens", "oh", "45701"], ["Somerset", "pa", "15501"], ["Tunkhannock", "pa", "18657"], ["Norwich", "ny", "13815"], ["Saranac Lake", "ny", "12983"],
  ["Ellsworth", "me", "04605"], ["Colebrook", "nh", "03576"], ["Driggs", "id", "83422"], ["Hawthorne", "nv", "89415"], ["Lakeview", "or", "97630"],
  ["Colfax", "wa", "99111"], ["Alturas", "ca", "96101"], ["Blanding", "ut", "84511"],
];
function draw() {
  let s = 20261234 >>> 0;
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
    picks.push({ key: p.k, year: 2022 });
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
const stored = market.twentyfourth_check;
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
const { model_factors: _mdl, make_factors: _mk, age_factor: _age, new_factor: _new, newer: _nw, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const engineWith = (model_factors, newF = newTested) =>
  fast(
    new Estimator(main, meta, ret, msrp, {
      ...base,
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
for (const f of earlierFiles("twentyfourth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "twentyfourth_listings.csv"))) {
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
const all = fs.existsSync(here + "twentyfourth_listings.csv") ? load("twentyfourth_listings.csv").map((c) => ({ ...c, repeat: earlier.has(c.key) })) : [];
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
  console.log("no ads yet: collect model/twentyfourth_listings.csv first (see the plan above)");
  process.exit(0);
}
// page bootstrap: 2000 resamples of whole search pages, 5th and 95th percentiles
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 34;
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

// Rule 1: the 2022-23 range
const midWith = (extra) => ({ ...(newTested ?? { from: 2024, factor: 1 }), mid: { from: 2022, extra_sd: extra } });
const insideWith = (rows, extra) => {
  const eng = engineWith(tested, midWith(extra));
  return rows.map((c) => {
    const r = eng.estimate(c.inputs, 0);
    return c.price >= r.low && c.price <= r.high;
  });
};
const midAds = everyday.filter((c) => c.year >= 2022 && c.year < (newTested?.from ?? 2024));
const deployedExtra = newTested?.mid?.extra_sd ?? 0;
insideWith(midAds, deployedExtra).forEach((x, i) => (midAds[i].in1 = x));
const rule1 = midAds.length ? { ads: midAds.length, pages: pagesOf(midAds).length, extra_sd_deployed: deployedExtra, in_range: share(midAds, "in1"), interval_90: boot(midAds, (rs) => share(rs, "in1")) } : { ads: 0 };
rule1.refit = !!rule1.ads && (rule1.interval_90[1] < 80 || rule1.interval_90[0] > 80);
if (rule1.refit) {
  rule1.grid = [];
  for (let i = 0; i <= 40; i++) {
    const x = i / 100, inside = insideWith(midAds, x).filter(Boolean).length;
    rule1.grid.push({ extra_sd: x, in_range: r1(inside / midAds.length) });
    if (inside / midAds.length >= 0.8) {
      rule1.extra_sd = x;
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
  rule_range_2022_23: rule1,
  lean: leanScore,
  by_group: { newest_corrected: score(everyday.filter((c) => c.newer)), not: score(everyday.filter((c) => !c.newer)) },
  by_years: Object.fromEntries(["2022", "2023", "2024", "2025"].map((k) => [k, score(everyday.filter((c) => c.year === +k))])),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: pastedScore,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.twentyfourth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.twentyfourth_check");
}
if (process.argv.includes("--apply")) {
  // rule 1: an extra range sd for model years 2022-23
  if (rule1.extra_sd != null) market.new_factor = { ...market.new_factor, mid: { from: 2022, extra_sd: rule1.extra_sd, ads: rule1.ads, source: "the twenty-fourth fresh test's rule 1 (model/twentyfourth_check.mjs)" } };
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("market.new_factor:", JSON.stringify(market.new_factor ?? null));
}
