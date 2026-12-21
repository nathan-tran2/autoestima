// Twelfth fresh test, written down before any of its ads were collected (Dec 21, 2026, night).
//
// Why: three changes went in after the eleventh test (model/model_calibrate.mjs, src/lib/paste.js), fit on
// the eleven spent tests and not yet checked on ads they didn't see:
// 1. The model corrections refit with the eleventh test's ads, each search page now weighted by its ads
//    (a page with one ad used to count as much as one with twelve). 31 models moved 3 points or more.
// 2. The range for corrected models narrowed again: sd 0.05 (model_factors[...].range_sd), from 0.07.
// 3. The paste step moves the estimate n / (n + n0) of the way toward the pasted ads, n0 = 4.7 (39% with
//    3 ads), instead of all the way, with its range refit around that (market.paste).
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads before
//   the result is reported as is.
// - The draw (run `node model/twelfth_check.mjs --draw`; deterministic, seed 20261222): 15 model families
//   drawn without replacement, with probability proportional to their 2021 training listings, from the same
//   FRAME as the tenth and eleventh tests. For each, a first model year Y drawn uniformly from the years
//   where Y and Y+1 were both sold, within 2015-2020, leaving out any Y whose pair shares a model year with
//   the tenth's or the eleventh's pair for that family. Then 30 metros drawn from METROS (none used by any
//   earlier search; mid-sized this time, since the eleventh's small metros left 8 pages empty and the
//   paste step needs pages of 4 or more ads), two per model in draw order.
// - Collection and screens exactly as the eleventh test.
// - Scored as the eleventh: typical miss and share inside the range as deployed, without the model
//   corrections and with neither; page-bootstrap 90% intervals. Also the site as the eleventh test ran it
//   (its corrections, range sd 0.07, full paste with market.pasted_band).
// - Rule 1, corrections: the refit stays unless the 90% interval of its gain in typical miss over the
//   corrections the eleventh test ran with lies wholly below zero, on ads of models with a correction.
//   Otherwise the corrections go back to model_calibration.after_tenth (and their range sd to 0.07).
// - Rule 2, range: on ads of models with a correction, the sd of 0.05 stays if the share inside its range
//   is at least as close to 80% as with 0.07 (same corrections). Otherwise it goes back to 0.07.
// - Rule 3, paste: on every page of 4 or more ads, each ad's estimate scaled from the next 3 ads on its page
//   (ratios outside 0.4-2.5 left out, as the site leaves them out). The partial pull stays unless the 90%
//   interval of its gain in typical miss over the full pull (same estimates) lies wholly below zero. Its
//   range (market.paste) stays if the share inside it is at least as close to 80% as the full pull's with
//   the old range (market.pasted_band). Otherwise each goes back.
// - It's unselected, so it joins the pooled headline (model/fresh_pooled.mjs), priced as deployed.
//
//   node model/twelfth_check.mjs --draw     (prints the draw)
//   node model/twelfth_check.mjs            (prints the scores)
//   node model/twelfth_check.mjs --write    (also stores them in public/data/market.json as twelfth_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";
import { earlierFiles } from "./test_order.mjs";
import { pastePull } from "../src/lib/paste.js";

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
// none used by any earlier search
const METROS = [
  ["Brownsville", "tx", "78520"], ["College Station", "tx", "77840"], ["Columbus", "ga", "31901"], ["Springfield", "oh", "45502"], ["Lafayette", "in", "47901"],
  ["Bloomington", "il", "61701"], ["Decatur", "il", "62521"], ["Oshkosh", "wi", "54901"], ["St. Joseph", "mo", "64501"], ["Manhattan", "ks", "66502"],
  ["Norman", "ok", "73069"], ["Grand Forks", "nd", "58201"], ["Helena", "mt", "59601"], ["Yuba City", "ca", "95991"], ["Napa", "ca", "94559"],
  ["Santa Maria", "ca", "93454"], ["Palmdale", "ca", "93550"], ["Mount Vernon", "wa", "98273"], ["Longview", "wa", "98632"], ["Corvallis", "or", "97330"],
  ["Ithaca", "ny", "14850"], ["Jamestown", "ny", "14701"], ["Plattsburgh", "ny", "12901"], ["Lewiston", "me", "04240"], ["Barnstable", "ma", "02601"],
  ["New London", "ct", "06320"], ["Vineland", "nj", "08360"], ["Toms River", "nj", "08753"], ["Chambersburg", "pa", "17201"], ["Martinsburg", "wv", "25401"],
  ["Parkersburg", "wv", "26101"], ["Charleston", "wv", "25301"], ["Danville", "va", "24541"], ["Goldsboro", "nc", "27530"], ["Jacksonville", "nc", "28540"],
  ["Sumter", "sc", "29150"], ["Aiken", "sc", "29801"], ["Warner Robins", "ga", "31088"], ["Auburn", "al", "36830"], ["Decatur", "al", "35601"],
  ["Hot Springs", "ar", "71901"], ["Elizabethtown", "ky", "42701"], ["Findlay", "oh", "45840"], ["Jackson", "mi", "49201"], ["Holland", "mi", "49423"],
];
// the tenth's and eleventh's pairs: a family drawn again can't share a model year with them
const EARLIER = {
  "jeep|wrangler": [2019, 2015], "ram|2500": [2017], "honda|accord": [2016, 2018], "kia|optima": [2016], "ford|mustang": [2016], "ford|explorer": [2017],
  "gmc|acadia": [2019], "toyota|tundra": [2016], "kia|soul": [2017, 2015], "honda|cr-v": [2016], "ford|f-150": [2016], "toyota|rav4": [2019, 2016],
  "gmc|sierra 1500": [2019], "audi|q5": [2019], "volkswagen|jetta": [2015], "chevrolet|silverado 2500hd": [2018], "toyota|highlander": [2019],
  "chevrolet|silverado 1500": [2017], "chevrolet|impala": [2015], "toyota|prius": [2018], "ford|focus": [2016], "subaru|outback": [2015], "audi|a4": [2018],
  "ram|3500": [2017], "ford|expedition": [2019], "honda|odyssey": [2019],
};
function draw() {
  let s = 20261222 >>> 0;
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
    const years = [];
    for (let y = lo; y <= hi; y++) if (!(EARLIER[p.k] || []).some((e) => Math.abs(y - e) <= 1)) years.push(y);
    if (!years.length) continue; // every pair overlaps an earlier test's: draw another family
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
const stored = market.twelfth_check;
const tested = stored?.model_factors_version ? Object.fromEntries(Object.entries(stored.model_factors_version).map(([k, v]) => [k, { ...v }])) : market.model_factors;
const testedMake = stored?.make_factors_version
  ? Object.fromEntries(Object.entries(stored.make_factors_version).map(([k, f]) => [k, { ...market.make_factors?.[k], factor: f }]))
  : market.make_factors;
const paste = stored?.paste_version ?? market.paste;
const oldBand = market.pasted_band;
// as the eleventh test ran: its corrections, with their range sd
const before = stored?.previous_factors_version ?? market.eleventh_check.model_factors_version;
const { model_factors: _mdl, make_factors: _mk, recent_range: _recentRange, mileage_factor: _mileage, state_factors: _stateF, ...base } = market;
const withSd = (fs_, sd) => Object.fromEntries(Object.entries(fs_).map(([k, v]) => [k, { factor: v.factor, ...(sd != null ? { range_sd: sd } : {}) }]));
const site = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake, model_factors: tested }));
const mid = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake, model_factors: withSd(tested, 0.07) }));
const previous = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake, model_factors: Object.fromEntries(Object.entries(before).map(([k, v]) => [k, { ...v }])) }));
const noModel = fast(new Estimator(main, meta, ret, msrp, { ...base, make_factors: testedMake }));
const neither = fast(new Estimator(main, meta, ret, msrp, base));

// every ad an earlier test priced, by make, model, year, mileage and price
const earlier = new Set();
for (const f of earlierFiles("twelfth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "twelfth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const all = fs.existsSync(here + "twelfth_listings.csv")
  ? fs.readFileSync(here + "twelfth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      return { make, model, trim, price: +price, city, inputs, page: `${make} ${model} · ${city}`, repeat: earlier.has([make, model, year, miles, price].join("|").toLowerCase()) };
    })
  : [];
const fresh = all.filter((c) => !c.repeat);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
const inside = (c, r) => c.price >= r.low && c.price <= r.high;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0), md = mid.estimate(c.inputs, 0), p = previous.estimate(c.inputs, 0), nm = noModel.estimate(c.inputs, 0), o = neither.estimate(c.inputs, 0);
  Object.assign(c, {
    est: r.estimate,
    estPrev: p.estimate,
    d: Math.log(r.estimate / c.price),
    dp: Math.log(p.estimate / c.price),
    dm: Math.log(nm.estimate / c.price),
    d0: Math.log(o.estimate / c.price),
    inRange: inside(c, r),
    inMid: inside(c, md),
    inPrevious: inside(c, p),
    inNoModel: inside(c, nm),
    inNeither: inside(c, o),
    halfWidth: Math.log(r.high / r.low) / 2,
    halfWidthMid: Math.log(md.high / md.low) / 2,
    corrected: !!r.market?.model,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
}
const everyday = fresh.filter((c) => !c.collector);
// the paste step, three ways: as deployed (partial pull, market.paste), full pull on the same estimates with
// the old range, and as the eleventh test ran it (its estimates, full pull, old range)
const pull3 = pastePull(3, paste.n0);
for (const p of new Set(everyday.map((c) => c.page))) {
  const pg = everyday.filter((c) => c.page === p);
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    const next = [1, 2, 3].map((k) => pg[(i + k) % pg.length]);
    const qs = next.map((o) => o.price / o.est).filter((q) => q > 0.4 && q < 2.5);
    const qp = next.map((o) => o.price / o.estPrev).filter((q) => q > 0.4 && q < 2.5);
    if (qs.length < 3) return;
    const v = c.est * median(qs) ** pull3, vFull = c.est * median(qs), vPrev = qp.length === 3 ? c.estPrev * median(qp) : null;
    const within = (x, b) => c.price >= x * Math.exp(b.q10) && c.price <= x * Math.exp(b.q90);
    c.pasted = { d: Math.log(v / c.price), dFull: Math.log(vFull / c.price), dPrev: vPrev && Math.log(vPrev / c.price), inRange: within(v, paste), inFull: within(vFull, oldBand), inPrev: vPrev ? within(vPrev, oldBand) : null };
  });
}
function score(rows) {
  if (!rows.length) return null;
  const share = (k) => r1(rows.filter((c) => c[k]).length / rows.length);
  return {
    cars: rows.length,
    bias: r1(median(rows.map((c) => c.d))),
    median_miss: r1(median(rows.map((c) => Math.abs(c.d)))),
    median_miss_previous: r1(median(rows.map((c) => Math.abs(c.dp)))),
    median_miss_no_model: r1(median(rows.map((c) => Math.abs(c.dm)))),
    median_miss_neither: r1(median(rows.map((c) => Math.abs(c.d0)))),
    in_range: share("inRange"),
    in_range_sd_07: share("inMid"),
    in_range_previous: share("inPrevious"),
    in_range_no_model: share("inNoModel"),
    in_range_neither: share("inNeither"),
    mean_half_width: r1(rows.reduce((a, c) => a + c.halfWidth, 0) / rows.length),
    mean_half_width_sd_07: r1(rows.reduce((a, c) => a + c.halfWidthMid, 0) / rows.length),
  };
}
function pastedScore(rows) {
  const p = rows.filter((c) => c.pasted);
  if (!p.length) return { cars: 0 };
  const pp = p.filter((c) => c.pasted.dPrev != null);
  return {
    cars: p.length,
    median_miss: r1(median(p.map((c) => Math.abs(c.pasted.d)))),
    median_miss_full_pull: r1(median(p.map((c) => Math.abs(c.pasted.dFull)))),
    median_miss_before: r1(median(p.map((c) => Math.abs(c.d)))),
    in_range: r1(p.filter((c) => c.pasted.inRange).length / p.length),
    in_range_full_pull_old_band: r1(p.filter((c) => c.pasted.inFull).length / p.length),
    as_eleventh_ran: { cars: pp.length, median_miss: pp.length ? r1(median(pp.map((c) => Math.abs(c.pasted.dPrev)))) : null, in_range: pp.length ? r1(pp.filter((c) => c.pasted.inPrev).length / pp.length) : null },
  };
}
function interval(rows) {
  const pages = [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
  let seed = 23;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const miss = [], inR = [], inM = [], gainRefit = [], gainModel = [], gainPull = [], inP = [], inPF = [];
  for (let b = 0; b < 2000; b++) {
    const rs = Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat();
    const s = score(rs), ps = pastedScore(rs);
    miss.push(s.median_miss), inR.push(s.in_range), inM.push(s.in_range_sd_07);
    gainRefit.push(Math.round((s.median_miss_previous - s.median_miss) * 10) / 10);
    gainModel.push(Math.round((s.median_miss_no_model - s.median_miss) * 10) / 10);
    if (ps.cars) gainPull.push(Math.round((ps.median_miss_full_pull - ps.median_miss) * 10) / 10), inP.push(ps.in_range), inPF.push(ps.in_range_full_pull_old_band);
  }
  const q = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))] : null);
  const iv = (a) => [q(a, 0.05), q(a, 0.95)];
  return { median_miss: iv(miss), in_range: iv(inR), in_range_sd_07: iv(inM), miss_lowered_by_refit: iv(gainRefit), miss_lowered_by_model: iv(gainModel), paste_miss_lowered_by_partial_pull: iv(gainPull), paste_in_range: iv(inP), paste_in_range_full_pull_old_band: iv(inPF) };
}
if (!everyday.length) {
  console.log("no ads yet: collect model/twelfth_listings.csv first (see the plan above)");
  process.exit(0);
}
for (const p of new Set(everyday.map((c) => c.page))) {
  const rs = everyday.filter((c) => c.page === p), s = score(rs);
  console.log(p.padEnd(40), String(rs.length).padStart(3), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " previous", String(s.median_miss_previous).padStart(5), " in", s.in_range, " sd .07", s.in_range_sd_07);
}
const corrected = everyday.filter((c) => c.corrected), cs = score(corrected), ci = corrected.length ? interval(corrected) : null;
const all_ = { ...score(everyday), interval_90: interval(everyday) }, ps = pastedScore(everyday);
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  model_factors_version: Object.fromEntries(Object.entries(tested).map(([k, v]) => [k, v.range_sd != null ? { factor: v.factor, range_sd: v.range_sd } : { factor: v.factor }])),
  make_factors_version: Object.fromEntries(Object.entries(testedMake || {}).map(([k, v]) => [k, v.factor])),
  previous_factors_version: before,
  paste_version: paste,
  pages: new Set(everyday.map((c) => c.page)).size,
  models: new Set(everyday.map((c) => `${c.make} ${c.model}`)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: all_,
  rule_corrections: cs && { ads: cs.cars, median_miss: cs.median_miss, median_miss_previous: cs.median_miss_previous, interval_90_gain: ci.miss_lowered_by_refit, refit_stays: !(ci.miss_lowered_by_refit[1] < 0) },
  rule_range: cs && { ads: cs.cars, in_range: cs.in_range, in_range_sd_07: cs.in_range_sd_07, interval_90: { in_range: ci.in_range, in_range_sd_07: ci.in_range_sd_07 }, mean_half_width: cs.mean_half_width, mean_half_width_sd_07: cs.mean_half_width_sd_07, narrower_stays: Math.abs(cs.in_range - 80) <= Math.abs(cs.in_range_sd_07 - 80) },
  rule_paste: ps.cars
    ? {
        ads: ps.cars,
        median_miss: ps.median_miss,
        median_miss_full_pull: ps.median_miss_full_pull,
        interval_90_gain: all_.interval_90.paste_miss_lowered_by_partial_pull,
        partial_pull_stays: !(all_.interval_90.paste_miss_lowered_by_partial_pull[1] < 0),
        in_range: ps.in_range,
        in_range_full_pull_old_band: ps.in_range_full_pull_old_band,
        interval_90: { in_range: all_.interval_90.paste_in_range, in_range_full_pull_old_band: all_.interval_90.paste_in_range_full_pull_old_band },
        new_range_stays: Math.abs(ps.in_range - 80) <= Math.abs(ps.in_range_full_pull_old_band - 80),
      }
    : null,
  by_group: { model_corrected: cs, not_corrected: score(everyday.filter((c) => !c.corrected)) },
  by_model: Object.fromEntries([...new Set(everyday.map((c) => `${c.make} ${c.model}`))].map((m) => [m, score(everyday.filter((c) => `${c.make} ${c.model}` === m))])),
  pasted: ps,
};
console.log(JSON.stringify({ ...out, model_factors_version: "(stored)", make_factors_version: "(stored)", previous_factors_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.twelfth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.twelfth_check");
}
