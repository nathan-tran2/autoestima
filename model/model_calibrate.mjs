// Model-level correction from the dealer ads we've priced (Dec 20, 2026, early morning).
//
// Why: after the index, brand-group, body-type and make moves, the biggest misses left are whole models
// sitting above or below where we put them (Ford EcoSport, Nissan Armada, Infiniti QX60, Chevy Malibu).
// No make factor can fix those; today's ads for the same model can, which is what pasting ads does on the
// Value page. Six fresh tests and the Edmunds sets have priced about 135 models against real dealer ads.
// For those models, this script turns that evidence into a standing correction, so a user gets the
// benefit without pasting anything.
//
// What it fits: one factor per model (make + model, all years), on top of every other move. The unit of
// evidence is a search page (one model around one metro, or one Edmunds model-year average): its lean is
// the median log(asking / estimate) over its ads, with the make factors in place. A model's correction
// is the mean of its pages' leans, shrunk toward none by empirical Bayes: k = tau^2 / (tau^2 + s^2 / n),
// with tau the spread between models and s the spread between pages of the same model. A model seen on
// one thin page moves a little; one seen on four full pages that agree moves most of the way.
//
// Checked by leaving one page out at a time: the model's factor refit without that page, then the page's
// ads priced. That's a user with a model we've seen, in a new place. A seventh fresh test, planned before
// collecting (model/seventh_check.mjs), checked it on new ads for 15 of these models: 13.6% typical miss
// with it, 23.6% without. After that test the factors were refit the same way with its ads added; the
// ones it checked are kept as model_calibration.previous and seventh_check.model_factors_version.
//
//   node model/model_calibrate.mjs            (prints the fit and the leave-one-page-out check)
//   node model/model_calibrate.mjs --write    (stores market.model_factors, market.model_calibration and market.paste)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, normModel } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => {
  const b = fs.readFileSync(dir + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json"), msrp = data("msrp.json");
const { model_factors: _old, model_calibration: _oldc, ...baseMarket } = market; // everything but this correction
const mainModel = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, retModel = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const engine = (m) => {
  const x = new Estimator(mainModel, meta, retModel, msrp, m);
  x.factors = () => [{ baseline: 0 }]; // only values and ranges are needed
  x.whatIf = () => [];
  x.valueCurve = () => [];
  return x;
};
const e = engine(baseMarket);

const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r1 = (x) => Math.round(x * 1000) / 10;

// the same inputs the test scripts typed in. Since Dec 21 (the twenty-seventh test) an ad counts once, in
// the first file that has it: a later test that found an earlier test's ad again (6 so far) had added it twice.
const seenAds = new Set();
const ads = (f, src, pageOf) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const seenKey = [make, model, year, miles, price].join("|").toLowerCase();
    if (seenAds.has(seenKey)) return null;
    seenAds.add(seenKey);
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = { ...withTrim({ manufacturer: make, model, trim: (trim || "").split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta), baseModel: model };
    // an ad the site would price as a collector car once its whole trim is typed in (a Shelby GT350 among
    // Mustangs) isn't the same car as the rest of its page; the tests pass only a trim's first word
    const fullTrimCollector = !!collectorCheck(make, model, trim || "");
    return { src, price: +price, inputs, page: `${src} · ${pageOf({ make, model, year, city })}`, ad: true, fullTrimCollector, trim };
  }).filter(Boolean);
const raleigh = fs.readFileSync(here + "edmunds_raleigh.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, list, miles] = l.split(",");
  return { src: "Edmunds Raleigh averages", price: +list, inputs: { manufacturer: make, model, year: +year, odometer: +miles, state: "nc", title_status: "clean" }, page: `raleigh ${make} ${model} ${year}`, ad: false };
});
const byCity = (c) => `${c.make} ${c.model} · ${c.city}`;
const rows = [
  ...raleigh,
  ...ads("edmunds_listings.csv", "Edmunds dealer ads", byCity),
  ...ads("carscom_listings.csv", "Cars.com, Dec 18", (c) => `${c.year} ${c.make} ${c.model}`),
  ...ads("fresh_listings.csv", "Autotrader, Dec 19", byCity),
  ...ads("third_listings.csv", "Autotrader, Dec 20", byCity),
  ...ads("fourth_listings.csv", "Autotrader, Dec 20 night", byCity),
  ...ads("fifth_listings.csv", "Autotrader, Dec 20 late night", byCity),
  ...ads("sixth_listings.csv", "Autotrader, Dec 20 early morning", byCity),
  ...ads("seventh_listings.csv", "Autotrader, Dec 20 morning", byCity),
  ...ads("eighth_listings.csv", "Autotrader, Dec 20 evening", byCity),
  ...ads("ninth_listings.csv", "Autotrader, Dec 20 before midnight", byCity),
  ...ads("tenth_listings.csv", "Autotrader, Dec 21 (random draw)", byCity),
  ...ads("eleventh_listings.csv", "Autotrader, Dec 21 (second random draw)", byCity),
  ...ads("twelfth_listings.csv", "Autotrader, Dec 21 (third random draw)", byCity),
  ...ads("thirteenth_listings.csv", "Autotrader, Dec 21 (models with no correction)", byCity),
  ...ads("fourteenth_listings.csv", "Autotrader, Dec 21 (fourth random draw)", byCity),
  // the eighteenth's ads only for the models it priced with no correction to share: ones the listings don't
  // know and reborn nameplates (its Corolla Crosses would otherwise move the Corolla's correction). The
  // fifteenth to seventeenth tests (2006-2014 and 2022-2024 cars) stay out: a correction covers every year
  // of its model and was fit on 2015-2021 ads; those years have their own checks (market.age_factor)
  ...ads("eighteenth_listings.csv", "Autotrader, Dec 21 (new and reborn nameplates)", byCity).map((r) => ({ ...r, onlySpecial: true })),
  // the nineteenth's ads, the same models in other model years and places, the same way (its own score
  // was as deployed then; these are only for the fit). The twentieth's 2024-25 cars stay out like the
  // seventeenth's.
  ...ads("nineteenth_listings.csv", "Autotrader, Dec 21 (the name-keyed corrections, other years)", byCity).map((r) => ({ ...r, onlySpecial: true })),
  // since the twenty-first test: the 2022-25 random draws, for each model's own newest-years correction
  // ("toyota|tundra@2022+", market.newer), kept apart from its older years' correction. Their ads move only
  // those keys. (The ninth test's few 2022 ads stay with their models' main corrections, as before.)
  ...ads("seventeenth_listings.csv", "Autotrader, Dec 21 (2022-24 cars, random draw)", byCity).map((r) => ({ ...r, newest: true })),
  ...ads("twentieth_listings.csv", "Autotrader, Dec 21 (2024-25 cars, random draw)", byCity).map((r) => ({ ...r, newest: true })),
  ...ads("twentyfirst_listings.csv", "Autotrader, Dec 21 (2024-25 cars, second random draw)", byCity).map((r) => ({ ...r, newest: true })),
  // and the twenty-second's, which checked those corrections on other ads of the same models
  ...ads("twentysecond_listings.csv", "Autotrader, Dec 21 (newest-years corrections, 2022-25)", byCity).map((r) => ({ ...r, newest: true })),
  // and the twenty-third's, 2022-25 cars of models that had none (their main corrections now stop at 2021)
  ...ads("twentythird_listings.csv", "Autotrader, Dec 21 (2022-25 cars of models with no newest-years correction)", byCity).map((r) => ({ ...r, newest: true })),
  // and the twenty-fourth's random draw of 2022-23 cars
  ...ads("twentyfourth_listings.csv", "Autotrader, Dec 21 (2022-23 cars, random draw)", byCity).map((r) => ({ ...r, newest: true })),
  // the twenty-seventh's random draw of 2015-21 cars, into the main corrections as the tenth to fourteenth's
  // were (its 2025-26 older-car siblings, the twenty-fifth and twenty-sixth, stay out like the fifteenth's)
  ...ads("twentyseventh_listings.csv", "Autotrader, Dec 21 (2015-21 cars, fifth random draw)", byCity),
  // since Dec 21 evening (before the thirty-fourth test): the twenty-eighth's 2015-21 draw and the
  // twenty-ninth's and thirtieth's 2020-21 draws join the main corrections the same way, and the
  // thirty-second's and thirty-third's 2024-25 draws join the newest-years ones (their ads move only those keys)
  ...ads("twentyeighth_listings.csv", "Autotrader, Dec 21 (2015-21 cars, sixth random draw)", byCity),
  ...ads("twentyninth_listings.csv", "Autotrader, Dec 21 (2020-21 cars, random draw)", byCity),
  ...ads("thirtieth_listings.csv", "Autotrader, Dec 21 (2020-21 cars, second random draw)", byCity),
  ...ads("thirtysecond_listings.csv", "Autotrader, Dec 21 (2024-25 cars, third random draw)", byCity).map((r) => ({ ...r, newest: true })),
  ...ads("thirtythird_listings.csv", "Autotrader, Dec 21 (2024-25 cars, fourth random draw)", byCity).map((r) => ({ ...r, newest: true })),
  // since Dec 21 night (before the thirty-sixth test): the thirty-fourth's random draw, its 2015-21 ads into
  // the main corrections and its 2022-23 ads into the newest-years ones, and the thirty-fifth's 2015-18 ads
  // into the main ones (its 2006-14 ads stay out, like every older-car test's)
  ...ads("thirtyfourth_listings.csv", "Autotrader, Dec 21 (2015-25 cars, random draw after the refit)", byCity).map((r) => (r.inputs.year >= 2022 ? { ...r, newest: true } : r)),
  ...ads("thirtyfifth_listings.csv", "Autotrader, Dec 21 (2006-18 cars, with the mileage factor)", byCity).filter((r) => r.inputs.year >= 2015),
  // since Dec 21 night (before the thirty-eighth test): the thirty-sixth's 2015-21 draw into the main corrections
  // and the thirty-seventh's random draw, its 2015-21 ads into the main ones and its 2022-23 ads into the
  // newest-years ones; every ad is now priced with the state factors (market.state_factors) in the base
  ...ads("thirtysixth_listings.csv", "Autotrader, Dec 21 (2015-21 cars, after the refit and the range rebalance)", byCity),
  ...ads("thirtyseventh_listings.csv", "Autotrader, Dec 21 (2015-23 cars, with the state factors)", byCity).map((r) => (r.inputs.year >= 2022 ? { ...r, newest: true } : r)),
];
// the first model year with its own correction (market.newer.from)
const NEWER = 2022;
// key: make and base model, as the model list names it with no trim ("nissan|rogue sport"); since Dec 21,
// a model the listings don't know is keyed by the name typed ("ford|maverick") and a reborn nameplate by
// name and the year it came back ("chevrolet|trailblazer@2021"), as Estimator.correctionKey looks them up
const keyRow = (inp) => e.row({ manufacturer: inp.manufacturer, model: inp.baseModel ?? inp.model, year: inp.year, odometer: inp.odometer, state: inp.state, title_status: "clean" });
const baseKey = (inp, newest) => {
  const row = keyRow(inp);
  return e.correctionKey(row) ?? (newest && inp.year >= NEWER ? `${row.manufacturer}|${row.model}@${NEWER}+` : `${row.manufacturer}|${row.model}`);
};
for (const r of rows) {
  const out = e.estimate(r.inputs, 0);
  Object.assign(r, { est: out.estimate, low: out.low, high: out.high, collector: !!out.collector || !!r.fullTrimCollector, key: baseKey(r.inputs, r.newest), special: !!e.correctionKey(keyRow(r.inputs)), full: out.row.model, y: Math.log(r.price / out.estimate) });
}
// an ad priced under 0.4 or over 2.5 times our estimate is left out of the fit, the same screen the paste
// step uses: those are mostly not the car's price (a down payment shown as the price) or not the same car
// (a Focus RS among Focuses). They stay in every test's score as collected.
for (const r of rows) r.newer = r.key.endsWith(`@${NEWER}+`);
const ok = rows.filter((r) => !r.collector && r.est > 0 && !/\|(other|unknown)(@\d+\+)?$/.test(r.key) && (!r.onlySpecial || r.special) && (!r.newest || r.newer) && r.price / r.est > 0.4 && r.price / r.est < 2.5);

// pages: one lean each
const pagesOf = (rs) => {
  const p = {};
  for (const r of rs) (p[r.page] ||= { page: r.page, key: r.key, ys: [], ad: r.ad }).ys.push(r.y);
  return Object.values(p).map((x) => ({ ...x, lean: median(x.ys) }));
};

// empirical-Bayes model factors from a list of pages
// Since Dec 21 (after the eleventh test), pages are weighted by how many ads they hold: a page's middle is
// a median of its ads, so a page with one ad says less about its model than a page with twelve (one 2018
// A4 in Walla Walla had moved the A4's correction by 10 points). Each page's lean counts with weight
// 1 / (b2 + 1.57 w2 / n): b2 the spread between pages of one model beyond what the ads' own scatter
// explains, w2 the scatter of single ads around their page's middle, n its ads (an Edmunds average counts
// as 12). Leaving one page out, it cut the miss on models seen elsewhere from 10.4% to 10.0%.
// `--unweighted` fits the earlier way, every page counting the same.
function fitWeighted(pages) {
  const nOf = (p) => (p.ad === false ? 12 : Math.min(12, p.ys.length));
  // within a page: the spread of single ads around the page's middle
  let sw = 0, dw = 0;
  for (const p of pages) if (p.ys.length >= 2) (sw += p.ys.reduce((a, y) => a + (y - p.lean) ** 2, 0)), (dw += p.ys.length - 1);
  const w2 = dw ? sw / dw : 0.02;
  const noise = (p) => (1.57 * w2) / nOf(p); // variance of a median of n ads
  // between pages of one model, less what the page medians' own noise explains
  const byModel = {};
  for (const p of pages) (byModel[p.key] ||= []).push(p);
  let ss = 0, df = 0, nz = 0;
  for (const ps of Object.values(byModel)) {
    if (ps.length < 2) continue;
    const mu = mean(ps.map((p) => p.lean));
    ss += ps.reduce((a, p) => a + (p.lean - mu) ** 2, 0);
    df += ps.length - 1;
    nz += ps.reduce((a, p) => a + noise(p), 0) * ((ps.length - 1) / ps.length);
  }
  const b2 = df ? Math.max(0.002, (ss - nz) / df) : 0.01;
  const models = Object.entries(byModel).map(([key, ps]) => {
    const ws = ps.map((p) => 1 / (b2 + noise(p))), tot = ws.reduce((a, x) => a + x, 0);
    return { key, n: ps.length, mean: ps.reduce((a, p, i) => a + ws[i] * p.lean, 0) / tot, v: 1 / tot };
  });
  const tau2 = Math.max(0, mean(models.map((m) => m.mean ** 2 - m.v)));
  const factors = {};
  for (const m of models) {
    const k = tau2 / (tau2 + m.v);
    factors[m.key] = { factor: r3(Math.exp(k * m.mean)), pages: m.n, raw: r3(Math.exp(m.mean)), shrink: r3(k) };
  }
  return { factors, s2: b2, tau2, w2 };
}
function fit(pages) {
  if (!process.argv.includes("--unweighted")) return fitWeighted(pages);
  const byModel = {};
  for (const p of pages) (byModel[p.key] ||= []).push(p.lean);
  let ss = 0, df = 0;
  for (const ls of Object.values(byModel)) {
    if (ls.length < 2) continue;
    const mu = mean(ls);
    ss += ls.reduce((a, x) => a + (x - mu) ** 2, 0);
    df += ls.length - 1;
  }
  const s2 = df ? ss / df : 0.02;
  const models = Object.entries(byModel).map(([key, ls]) => ({ key, n: ls.length, mean: mean(ls) }));
  const tau2 = Math.max(0, mean(models.map((m) => m.mean ** 2 - s2 / m.n)));
  const factors = {};
  for (const m of models) {
    const k = tau2 / (tau2 + s2 / m.n);
    factors[m.key] = { factor: r3(Math.exp(k * m.mean)), pages: m.n, raw: r3(Math.exp(m.mean)), shrink: r3(k) };
  }
  return { factors, s2, tau2 };
}

const allPages = pagesOf(ok);
{
  // the site looks a model up by the longest base model its row's model starts with; check that every ad
  // here would find its own base that way
  const bases = {};
  for (const r of ok) (bases[r.key.split("|")[0]] ||= new Set()).add(r.key.split("|")[1]);
  const lookup = (make, m) => [...(bases[make] || [])].sort((a, b) => normModel(b).length - normModel(a).length).find((k) => normModel(m) === normModel(k) || normModel(m).startsWith(normModel(k) + " "));
  // (keys for models the listings don't know and for reborn nameplates are found by correctionKey instead)
  const off = ok.filter((r) => !r.special && !r.newer && lookup(r.key.split("|")[0], r.full) !== r.key.split("|")[1]);
  console.log(`lookup parity: ${ok.length - off.length} of ${ok.length} rows find their own model` + (off.length ? `; not: ${[...new Set(off.map((r) => `${r.key} <- ${r.full}`))].slice(0, 12).join(", ")}` : ""));
}
const full = fit(allPages);
for (const [k, f] of Object.entries(full.factors)) f.ads = ok.filter((r) => r.ad && r.key === k).length;

// leave one page out
const scored = [];
for (const p of allPages) {
  const f = fit(allPages.filter((x) => x !== p)).factors[p.key];
  const g = f?.factor ?? 1;
  for (const r of ok.filter((r) => r.ad && r.page === p.page)) {
    const inside = (h) => r.price >= r.low * h && r.price <= r.high * h;
    scored.push({ r, g, pagesElsewhere: f?.pages ?? 0, src: r.src, seen: !!f, before: Math.abs(r.y), after: Math.abs(r.y - Math.log(g)), in_before: inside(1), in_after: inside(g) });
  }
}
const summary = (s) => ({
  ads: s.length,
  median_miss_before: r1(median(s.map((x) => x.before))),
  median_miss_after: r1(median(s.map((x) => x.after))),
  in_range_before: r1(mean(s.map((x) => +x.in_before))),
  in_range_after: r1(mean(s.map((x) => +x.in_after))),
});
const seen = scored.filter((x) => x.seen);
const check = {
  model_seen_elsewhere: summary(seen),
  model_not_seen_elsewhere: summary(scored.filter((x) => !x.seen)),
  by_set: Object.fromEntries([...new Set(seen.map((x) => x.src))].map((s) => [s, summary(seen.filter((x) => x.src === s))])),
};

// Range width for a model with a correction (added Dec 21, after the tenth test). Every car's 2021 error
// band is widened for the doubt about how far its own model moved since 2021 (market.factor_sd, set by
// model/range_calibrate.mjs on ads priced before any model correction existed). Once a model's correction
// rests on dealer ads, part of that doubt is gone, and the fresh tests show it: ranges for corrected models
// held 87-92% of asking prices against the 80% they're built for. So corrected models get their own sd,
// set the way factor_sd was: the smallest value, in steps of 0.01, at which the ads of models seen on other
// pages land inside the range at least 80% of the time, leaving each page out of its model's correction.
// Since Dec 21 the sd is set on 2015-2021 model years of models the listings know, as before: older years
// carry the age factor's own extra sd (market.age_factor), and models the listings don't know are priced
// with the make's wider band, so either would hold the range open for everyone else.
// Since Dec 21 night (before the thirty-sixth test) the sd is set on 2015-19 model years only, and the 2020-21
// extra sd (market.recent_range, first set by the twenty-ninth test's rule when this sd was 0.04) is set after
// it, the same way, on 2020-21 ads: leaving each page out, the 0.01 sd and the 0.11 extra held 77-79% of
// 2015-19 asks but 87.7% of 2020-21 ones.
const RR = baseMarket.recent_range;
const seenPick = seen.filter(({ r }) => !r.special && !r.newer && r.inputs.year >= 2015 && !(RR && r.inputs.year >= RR.from));
const sdIn = (sd) => {
  const x = engine({ ...baseMarket, factor_sd: sd });
  return seenPick.map(({ r, g }) => {
    const o = x.estimate(r.inputs, 0);
    return { src: r.src, pages: 0, inside: r.price >= o.low * g && r.price <= o.high * g, half: Math.log(o.high / o.low) / 2 };
  });
};
const sdGrid = [];
for (let i = 0; i <= Math.round((baseMarket.factor_sd ?? 0.14) * 100); i++) {
  const sd = i / 100, s = sdIn(sd);
  s.forEach((x, j) => (x.pages = seenPick[j].pagesElsewhere));
  sdGrid.push({ sd, in_range: r1(mean(s.map((x) => +x.inside))), half_width: r1(mean(s.map((x) => x.half))), s });
}
const pick = sdGrid.find((g) => g.in_range >= 80) ?? sdGrid[sdGrid.length - 1];
// the 2020-21 extra sd, with the sd just set: the smallest 0.01 step that puts 80% of those years' ads of
// models seen on other pages inside the range, leaving each page out of its model's correction
const seenRecent = RR ? seen.filter(({ r }) => !r.special && !r.newer && r.inputs.year >= RR.from && r.inputs.year <= RR.until) : [];
const recentGrid = [];
for (let i = 0; RR && i <= 15; i++) {
  const x = engine({ ...baseMarket, factor_sd: pick.sd, recent_range: { ...RR, extra_sd: i / 100 } });
  const s = seenRecent.map(({ r, g }) => {
    const o = x.estimate(r.inputs, 0);
    return { inside: r.price >= o.low * g && r.price <= o.high * g, half: Math.log(o.high / o.low) / 2 };
  });
  recentGrid.push({ extra_sd: i / 100, in_range: r1(mean(s.map((x) => +x.inside))), half_width: r1(mean(s.map((x) => x.half))) });
  if (mean(s.map((x) => +x.inside)) >= 0.8) break;
}
const recentPick = recentGrid.at(-1);
const bySub = (s, f) => Object.fromEntries([...new Set(s.map(f))].sort().map((k) => [k, { ads: s.filter((x) => f(x) === k).length, in_range: r1(mean(s.filter((x) => f(x) === k).map((x) => +x.inside))) }]));
const pagesBucket = (x) => (x.pages >= 4 ? "4+ other pages" : x.pages >= 2 ? "2-3 other pages" : "1 other page");
check.range_for_corrected_models = {
  ads: seenPick.length,
  factor_sd: pick.sd,
  in_range: pick.in_range,
  mean_half_width: pick.half_width,
  factor_sd_before: baseMarket.factor_sd,
  in_range_before: sdGrid[sdGrid.length - 1].in_range,
  mean_half_width_before: sdGrid[sdGrid.length - 1].half_width,
  grid: sdGrid.map(({ sd, in_range, half_width }) => ({ sd, in_range, half_width })),
  by_set: Object.fromEntries(Object.entries(bySub(pick.s, (x) => x.src)).map(([k, v]) => [k, { ...v, in_range_before: bySub(sdGrid[sdGrid.length - 1].s, (x) => x.src)[k].in_range }])),
  by_pages: Object.fromEntries(Object.entries(bySub(pick.s, pagesBucket)).map(([k, v]) => [k, { ...v, in_range_before: bySub(sdGrid[sdGrid.length - 1].s, pagesBucket)[k].in_range }])),
};
if (RR) check.recent_range = { from: RR.from, until: RR.until, ads: seenRecent.length, factor_sd: pick.sd, extra_sd: recentPick.extra_sd, in_range: recentPick.in_range, mean_half_width: recentPick.half_width, extra_sd_before: RR.extra_sd, grid: recentGrid };

// How far to move toward 3 pasted ads (added Dec 21, after the eleventh test). The paste step on the Value
// page scales our estimate by the median ratio of the pasted ads' asking prices to our estimates for them.
// With the model corrections in place our estimate is often already close, and the last two fresh tests
// found pasting added a little noise (8.7% -> 9.4%, 10.9% -> 10.5%). Here, every page of 4 or more ads,
// each ad priced with its model's correction left out of that page (as above), scaled by ratio^w using the
// next 3 ads on its page, for w from 0 to 1.
const pasteByPage = {};
for (const x of scored) if (x.r.ad) (pasteByPage[x.r.page] ||= []).push(x);
const pasteRowsFor = (n) => {
  const out = [];
  for (const pg of Object.values(pasteByPage)) {
    if (pg.length < n + 1) continue;
    pg.forEach((x, i) => {
      const qs = Array.from({ length: n }, (_, k) => pg[(i + k + 1) % pg.length]).map((o) => o.r.price / (o.r.est * o.g)).filter((q) => q > 0.4 && q < 2.5);
      if (qs.length < n) return;
      out.push({ y: Math.log(x.r.price / (x.r.est * x.g)), m: Math.log(median(qs)), seen: x.seen, src: x.r.src, page: x.r.page });
    });
  }
  return out;
};
const pasteRows = pasteRowsFor(3);
// the pull that minimizes the mean absolute miss, in steps of 0.01
const bestW = (rows) => {
  let best = null;
  for (let i = 0; i <= 100; i++) {
    const w = i / 100, mae = mean(rows.map((x) => Math.abs(x.y - w * x.m)));
    if (!best || mae < best.mae) best = { w, mae };
  }
  return best.w;
};
const byN = Object.fromEntries([2, 3, 5, 7, 9].map((n) => {
  const rs = pasteRowsFor(n), w = bestW(rs);
  return [n, { ads: rs.length, w, n0: r3((n * (1 - w)) / w), miss_at_w: r1(median(rs.map((x) => Math.abs(x.y - w * x.m)))), miss_none: r1(median(rs.map((x) => Math.abs(x.y)))), miss_full: r1(median(rs.map((x) => Math.abs(x.y - x.m)))) }];
}));
console.log("paste pull by number of ads:", JSON.stringify(byN));
// one shrinkage for any number of ads n: pull n / (n + n0) of the way, n0 fit on all five counts together
// (the same form as the model corrections), then the 10th and 90th percentiles of what's left at n = 3,
// which is when the Value page shows a range around the pasted number
const pasteSets = [2, 3, 5, 7, 9].map((n) => ({ n, rows: pasteRowsFor(n) }));
let pasteFit = null;
for (let i = 1; i <= 200; i++) {
  const n0 = i / 10;
  const mae = mean(pasteSets.flatMap(({ n, rows }) => rows.map((x) => Math.abs(x.y - (n / (n + n0)) * x.m))));
  if (!pasteFit || mae < pasteFit.mae) pasteFit = { n0, mae };
}
const w3 = 3 / (3 + pasteFit.n0), left3 = pasteRows.map((x) => x.y - w3 * x.m).sort((a, b) => a - b), at = (p) => left3[Math.floor(p * (left3.length - 1))];
check.paste = {
  n0: pasteFit.n0,
  pull_at_3: r3(w3),
  q10: r3(at(0.1)),
  q90: r3(at(0.9)),
  ads: pasteRows.length,
  pages: new Set(pasteRows.map((x) => x.page)).size,
  median_miss: r1(median(pasteRows.map((x) => Math.abs(x.y - w3 * x.m)))),
  median_miss_full_pull: r1(median(pasteRows.map((x) => Math.abs(x.y - x.m)))),
  median_miss_no_paste: r1(median(pasteRows.map((x) => Math.abs(x.y)))),
  in_old_band_full_pull: r1(mean(pasteRows.map((x) => +(x.y - x.m >= baseMarket.pasted_band.q10 && x.y - x.m <= baseMarket.pasted_band.q90)))),
  by_ads: byN,
};
console.log("paste:", JSON.stringify({ ...check.paste, by_ads: undefined }));
const pasteAt = (rows, w) => {
  const d = rows.map((x) => x.y - w * x.m).sort((a, b) => a - b), q = (p) => d[Math.floor(p * (d.length - 1))];
  return { w, ads: rows.length, median_miss: r1(median(d.map(Math.abs))), q10: r3(q(0.1)), q90: r3(q(0.9)) };
};
check.paste_weight = {
  ads: pasteRows.length,
  pages: new Set(pasteRows.map((x) => x.page)).size,
  all: Array.from({ length: 11 }, (_, i) => pasteAt(pasteRows, i / 10)),
  model_seen_elsewhere: Array.from({ length: 11 }, (_, i) => pasteAt(pasteRows.filter((x) => x.seen), i / 10)),
  model_not_seen: Array.from({ length: 11 }, (_, i) => pasteAt(pasteRows.filter((x) => !x.seen), i / 10)),
};

// Range spread (added Dec 20, evening, after the eighth test): some models' asking prices scatter far more
// within one search page than others' (heavy-duty pickups: diesel or gas, work truck or King Ranch), so a
// range that holds 80% for a Camry holds far fewer for an F-250. For each model, the median distance of
// its ads from their page's middle, over the same median for all ads, on pages with 3 or more ads. Kept
// only above 1 (no range is narrowed), shrunk toward 1 by n / (n + 20) ads, capped at 1.5, and used to
// widen that model's range around its middle. Checked by leaving one page out, as above.
const spreadPages = allPages.filter((p) => p.ys.length >= 3 && ok.some((r) => r.ad && r.page === p.page));
const devs = spreadPages.flatMap((p) => p.ys.map((y) => ({ key: p.key, page: p.page, dev: Math.abs(y - p.lean) })));
const overallDev = median(devs.map((d) => d.dev));
const spreadFit = (ds) => {
  const by = {};
  for (const d of ds) (by[d.key] ||= []).push(d.dev);
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, Math.min(1.5, Math.exp(Math.max(0, (Math.log(median(v) / overallDev) * v.length) / (v.length + 20))))]));
};
const spreads = spreadFit(devs);
// Not applied any more: the ninth fresh test's planned rule took the spread out (with it, 90.5% of the ads
// of widened models fell inside the range, against 76.8% without and 80% targeted). It's still measured
// and reported here; --with-spread puts it back in market.model_factors.
if (process.argv.includes("--with-spread")) for (const [k, g] of Object.entries(spreads)) if (full.factors[k] && g > 1.005) full.factors[k].spread = r3(g);
let sIn0 = 0, sIn1 = 0, sN = 0, sW0 = 0, sW1 = 0;
const hd = { ads: 0, in0: 0, in1: 0 }, isHD = (k) => /\|(f-250|f-350|silverado 2500hd|silverado 3500hd|sierra 2500hd|2500|3500)$/.test(k);
for (const p of allPages) {
  const g = spreadFit(devs.filter((d) => d.page !== p.page))[p.key] ?? 1;
  const f = full.factors[p.key]?.factor ?? 1;
  for (const r of ok.filter((r) => r.ad && r.page === p.page)) {
    const mid = (Math.log(r.low * f) + Math.log(r.high * f)) / 2, half = (Math.log(r.high) - Math.log(r.low)) / 2, at = Math.abs(Math.log(r.price) - mid);
    sN++, (sIn0 += at <= half), (sIn1 += at <= half * g), (sW0 += half), (sW1 += half * g);
    if (isHD(p.key)) hd.ads++, (hd.in0 += at <= half), (hd.in1 += at <= half * g);
  }
}
check.range_spread = { ads: sN, typical_distance_from_page_middle: r1(overallDev), in_range_before: r1(sIn0 / sN), in_range_after: r1(sIn1 / sN), mean_half_width_before: r1(sW0 / sN), mean_half_width_after: r1(sW1 / sN), heavy_duty_pickups: { ads: hd.ads, in_range_before: r1(hd.in0 / hd.ads), in_range_after: r1(hd.in1 / hd.ads) }, note: "with today's model factors in place; only the spread is left out with the page. Measured, not applied since the ninth test" };

// stored with each model's correction, so the factor versions earlier tests saved (factor numbers only)
// still price as they did
for (const f of Object.values(full.factors)) f.range_sd = pick.sd;

const list = Object.entries(full.factors).sort((a, b) => a[1].factor - b[1].factor);
console.log(`${list.length} models; s = ${r3(Math.sqrt(full.s2))} between pages of a model, tau = ${r3(Math.sqrt(full.tau2))} between models`);
console.log("lowest:", list.slice(0, 10).map(([k, f]) => `${k} ${f.factor} (${f.pages}p, k ${f.shrink})`).join("; "));
console.log("highest:", list.slice(-10).map(([k, f]) => `${k} ${f.factor} (${f.pages}p, k ${f.shrink})`).join("; "));
console.log("widest:", Object.entries(full.factors).filter(([, f]) => f.spread).sort((a, b) => b[1].spread - a[1].spread).slice(0, 12).map(([k, f]) => `${k} ${f.spread}`).join(", "));
console.log("leave one page out:", JSON.stringify(check, null, 1));

if (process.argv.includes("--write")) {
  const old = market.model_calibration;
  const prev = old && { sets: old.sets, factors: Object.fromEntries(Object.entries(market.model_factors || {}).map(([k, v]) => [k, v.factor])), models: old.models, pages: old.pages, ads: old.ads, s: old.s, tau: old.tau, leave_one_page_out: old.leave_one_page_out };
  market.model_factors = full.factors;
  if (RR && check.recent_range && RR.extra_sd !== check.recent_range.extra_sd)
    market.recent_range = { ...RR, extra_sd: check.recent_range.extra_sd, ads: check.recent_range.ads, previous_extra_sd: RR.extra_sd, previous_source: RR.source, source: "model/model_calibrate.mjs (Dec 21 night): the smallest 0.01 step putting 80% of 2020-21 ads of models seen on other pages inside, each page left out of its model's correction, with the corrected-model sd set on 2015-19 ads" };
  // the first model year whose own correction a model can have (Estimator.modelFactorFor)
  market.newer = { ...market.newer, from: NEWER, keys: Object.keys(full.factors).filter((k) => k.endsWith(`@${NEWER}+`)).length, sets: "the seventeenth, twentieth to twenty-fourth, thirty-second and thirty-third fresh tests (2022-25 cars)" };
  market.model_calibration = {
    previous: old?.previous ?? prev,
    // the fit after the seventh test, which the eighth test ran with (its factors are also eighth_check.model_factors_version)
    after_seventh: old?.after_seventh,
    // the fit after the eighth test, which the ninth test ran with (also ninth_check.model_factors_version)
    after_eighth: old?.after_eighth,
    // the fit after the ninth test, which the tenth test ran with (also tenth_check.model_factors_version)
    after_ninth: old?.after_ninth ?? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, method: _m, ...stats } = old;
      const factors = prev.factors; // read before market.model_factors was replaced above
      const tested = market.tenth_check?.model_factors_version;
      if (tested && JSON.stringify(tested) !== JSON.stringify(factors)) throw new Error("the stored factors aren't the ones the tenth test ran with");
      return { ...stats, factors };
    })(),
    // the fit after the tenth test, which the eleventh test ran with (also eleventh_check.model_factors_version)
    after_tenth: old?.after_tenth ?? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, method: _m, ...stats } = old;
      const tested = market.eleventh_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the eleventh test ran with");
      return { ...stats, factors: prev.factors };
    })(),
    // the fit after the eleventh test, which the twelfth test ran with (also twelfth_check.model_factors_version)
    after_eleventh: old?.after_eleventh ?? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, method: _m, ...stats } = old;
      const tested = market.twelfth_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the twelfth test ran with");
      return { ...stats, factors: prev.factors, paste: market.paste };
    })(),
    // the fit after the twelfth test, which the thirteenth test ran with (also thirteenth_check.model_factors_version)
    after_twelfth: old?.after_twelfth ?? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, method: _m, ...stats } = old;
      const tested = market.thirteenth_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the thirteenth test ran with");
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })(),
    // the fit after the thirteenth test, which the fourteenth to eighteenth tests ran with (also
    // fourteenth_check.model_factors_version)
    after_thirteenth: old?.after_thirteenth ?? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, method: _m, ...stats } = old;
      const tested = market.fourteenth_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the fourteenth test ran with");
      // the paste step as the fourteenth test ran it (its k, the scaled range, came out after that test)
      return { ...stats, factors: prev.factors, paste: market.fourteenth_check?.paste_version ?? { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })(),
    // the fit after the eighteenth test (its ads and the fourteenth's added, and corrections for models the
    // listings don't know), kept when the next refit replaces it
    after_eighteenth: old?.after_eighteenth ?? (old?.after_thirteenth && old.sets?.includes("eighteenth") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, method: _m, ...stats } = old;
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the twenty-seventh test, which the twenty-eighth to thirty-third tests ran with, kept when
    // the next refit replaces it (checked against the factors the thirty-third test stored)
    after_twentyseventh: old?.after_twentyseventh ?? (old?.after_twentyfourth && old.sets?.includes("twenty-seventh") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, after_twentysecond: _k, after_twentythird: _q, after_twentyfourth: _r, after_twentyseventh: _z, method: _m, ...stats } = old;
      const tested = market.thirtythird_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the thirty-third test ran with");
      const sd = tested && Object.values(tested)[0]?.range_sd;
      return { ...stats, factors: prev.factors, range_sd: sd ?? null, paste: market.thirtythird_check?.paste_version ?? { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the thirty-fifth test's ads, which the thirty-sixth and thirty-seventh tests ran with, kept
    // when the next refit replaces it (checked against the factors the thirty-seventh test stored)
    after_thirtysixth: old?.after_thirtysixth ?? (old?.after_thirtyfourth && old.sets?.includes("thirty-fifth") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, after_twentysecond: _k, after_twentythird: _q, after_twentyfourth: _r, after_twentyseventh: _z, after_thirtyfourth: _y, after_thirtysixth: _x, method: _m, ...stats } = old;
      const tested = market.thirtyseventh_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the thirty-seventh test ran with");
      const sd = tested && Object.values(tested)[0]?.range_sd;
      return { ...stats, factors: prev.factors, range_sd: sd ?? null, recent_extra_sd: market.thirtyseventh_check?.recent_range_version?.extra_sd ?? null, paste: market.thirtyseventh_check?.paste_version ?? { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the thirty-third test's refit, which the thirty-fourth and thirty-fifth tests ran with,
    // kept when the next refit replaces it (checked against the factors the thirty-fifth test stored)
    after_thirtyfourth: old?.after_thirtyfourth ?? (old?.after_twentyseventh && old.sets?.includes("thirty-second") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, after_twentysecond: _k, after_twentythird: _q, after_twentyfourth: _r, after_twentyseventh: _z, after_thirtyfourth: _y, after_thirtysixth: _x, method: _m, ...stats } = old;
      const tested = market.thirtyfifth_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the thirty-fifth test ran with");
      const sd = tested && Object.values(tested)[0]?.range_sd;
      return { ...stats, factors: prev.factors, range_sd: sd ?? null, paste: market.thirtyfifth_check?.paste_version ?? { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the twenty-fourth test, which the twenty-fifth to twenty-seventh tests ran with, kept when
    // the next refit replaces it
    after_twentyfourth: old?.after_twentyfourth ?? (old?.after_twentythird && old.sets?.includes("twenty-fourth") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, after_twentysecond: _k, after_twentythird: _q, after_twentyfourth: _r, method: _m, ...stats } = old;
      const tested = market.twentyseventh_check?.model_factors_version;
      if (tested && Object.entries(tested).some(([k, v]) => v.factor !== prev.factors[k])) throw new Error("the stored factors aren't the ones the twenty-seventh test ran with");
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the twenty-third test, which the twenty-fourth test ran with, kept when the next refit
    // replaces it
    after_twentythird: old?.after_twentythird ?? (old?.after_twentysecond && old.sets?.includes("twenty-third") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, after_twentysecond: _k, after_twentythird: _q, method: _m, ...stats } = old;
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the twenty-second test (its ads added to the newest-years corrections), which the
    // twenty-third test ran with, kept when the next refit replaces it
    after_twentysecond: old?.after_twentysecond ?? (old?.after_twentyfirst && old.sets?.includes("twenty-second") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, after_twentysecond: _k, method: _m, ...stats } = old;
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the twenty-first test (newest-years corrections from the 2022-25 random draws), kept
    // when the next refit replaces it
    after_twentyfirst: old?.after_twentyfirst ?? (old?.after_nineteenth && old.sets?.includes("twenty-first") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, after_twentyfirst: _j, method: _m, ...stats } = old;
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    // the fit after the nineteenth test (its ads added for the name-keyed corrections), kept when the next
    // refit replaces it
    after_nineteenth: old?.after_nineteenth ?? (old?.after_eighteenth && old.sets?.includes("nineteenth") ? (() => {
      const { previous: _p, after_seventh: _s, after_eighth: _e, after_ninth: _n, after_tenth: _t, after_eleventh: _l, after_twelfth: _w, after_thirteenth: _h, after_eighteenth: _g, after_nineteenth: _i, method: _m, ...stats } = old;
      return { ...stats, factors: prev.factors, paste: { n0: market.paste.n0, q10: market.paste.q10, q90: market.paste.q90 } };
    })() : undefined),
    method: process.argv.includes("--unweighted")
      ? "Empirical-Bayes model factors on per-page leans from every dealer-price set, after the make factors (model/model_calibrate.mjs)"
      : "Empirical-Bayes model factors on per-page leans from every dealer-price set, after the make factors, each page weighted by its ads (model/model_calibrate.mjs)",
    w: full.w2 != null ? r3(Math.sqrt(full.w2)) : undefined,
    sets: "Edmunds Raleigh averages, Edmunds dealer ads, the first fourteen fresh tests, the twenty-seventh to thirtieth and the thirty-fourth to thirty-seventh tests' 2015-21 cars, the eighteenth's and nineteenth's new and reborn nameplates, and the seventeenth, twentieth to twenty-fourth, thirty-second to thirty-fourth and thirty-seventh tests' 2022-25 cars for newest-years corrections",
    models: list.length,
    pages: allPages.length,
    ads: ok.filter((r) => r.ad).length,
    s: r3(Math.sqrt(full.s2)),
    tau: r3(Math.sqrt(full.tau2)),
    viewed: "Sept-Dec 2026",
    leave_one_page_out: check,
  };
  // the paste step's pull (market.pasted_band stays as the earlier tests used it). Its range is set from the
  // recent fresh tests' own estimates since Dec 21 (model/fresh_pooled.mjs --paste-band --write): the range fit
  // here, on estimates whose make factors had seen the same ads, held 75% of the twelfth test's ads, not 80%.
  market.paste = { ...(market.paste || {}), n0: check.paste.n0, ads: 3 };
  if (market.paste.q10 == null) Object.assign(market.paste, { q10: check.paste.q10, q90: check.paste.q90 });
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.model_factors, market.model_calibration and market.paste");
}
