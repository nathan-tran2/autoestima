// Trim corrections from the dealer ads we've priced (Dec 22, 2026). Plan and rule: model/trim_factor_check.md,
// written before this check ran.
//
// Why: the price model barely tells one trim of a model from another (its 2021 Craigslist listings often have
// none), and the model corrections move a whole model, so a Ford F-250 XL work truck priced 28-57% over its ask
// in test after test while an F-250 Platinum and a Silverado 2500HD High Country priced well under. This fits
// one factor per make + model + first trim word, on top of every other correction, shrunk by empirical Bayes
// over search pages the way model/model_calibrate.mjs shrinks the model corrections, and checks it by leaving
// each fresh test out of its own fit.
//
//   node model/trim_calibrate.mjs            (prints the check)
//   node model/trim_calibrate.mjs --write    (stores market.trim_factors and market.trim_factor_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, trimWord } from "../src/engine/estimator.js";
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
const { trim_factors: _old, trim_factor_check: _oldc, ...asSite } = market; // the site as it stands, without this correction
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const e = new Estimator(main, meta, ret, msrp, asSite);
e.factors = () => [{ baseline: 0 }];
e.whatIf = () => [];
e.valueCurve = () => [];

// the unpicked fresh tests, as model/fresh_pooled.mjs pools them
const TESTS = ["carscom", "fresh", "third", "fourth", "fifth", "sixth", "tenth", "eleventh", "twelfth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "twentieth", "twentyfirst", "twentyfourth", "twentyfifth", "twentysixth", "twentyseventh", "twentyeighth", "twentyninth", "thirtieth", "thirtyfirst", "thirtysecond", "thirtythird", "thirtyfourth", "thirtyfifth", "thirtysixth", "thirtyseventh", "thirtyeighth", "thirtyninth", "fortieth"];
const rows = [], seen = new Set();
for (const t of TESTS) {
  const f = here + t + "_listings.csv";
  if (!fs.existsSync(f)) throw new Error(`missing ${f}`);
  for (const l of fs.readFileSync(f, "utf8").trim().split("\n").slice(1)) {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const seenKey = [make, model, year, miles, price].join("|").toLowerCase();
    if (seen.has(seenKey)) continue;
    seen.add(seenKey);
    if (collectorCheck(make, model, trim || "")) continue;
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    // the trim as the ad lists it, as a user would type it in
    const inputs = { ...withTrim({ manufacturer: make, model, trim: trim || "", year: +year, odometer: +miles, state, title_status: "clean", drive }, meta), baseModel: model };
    const r = e.estimate(inputs, 0);
    if (r.collector || !(r.estimate > 0)) continue;
    const key = e.trimKey(e.row(inputs));
    rows.push({ test: t, page: `${t}|${make}|${model}|${city}`, key, year: +year, price: +price, est: r.estimate, low: r.low, high: r.high, y: Math.log(+price / r.estimate) });
  }
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;

// factors from a set of ads: { key: { factor, ads, pages, tests } }
function fit(rs) {
  const pages = new Map();
  for (const r of rs) {
    if (!r.key || r.y < Math.log(0.4) || r.y > Math.log(2.5)) continue; // asks under 0.4 or over 2.5x our estimate
    const k = `${r.key}§${r.page}`;
    if (!pages.has(k)) pages.set(k, { key: r.key, test: r.test, ys: [] });
    pages.get(k).ys.push(r.y);
  }
  const byKey = new Map();
  for (const p of pages.values()) {
    if (!byKey.has(p.key)) byKey.set(p.key, { leans: [], tests: new Set(), ads: 0 });
    const k = byKey.get(p.key);
    k.leans.push(median(p.ys));
    k.tests.add(p.test);
    k.ads += p.ys.length;
  }
  const keys = [...byKey.entries()].filter(([, v]) => v.leans.length >= 2 && v.tests.size >= 2);
  if (!keys.length) return { factors: {}, tau2: 0, s2: 0 };
  // s^2: pooled spread of page leans within a key; tau^2: spread of key means between keys, less the noise
  let ss = 0, df = 0;
  for (const [, v] of keys) {
    const m = mean(v.leans);
    ss += v.leans.reduce((s, x) => s + (x - m) ** 2, 0);
    df += v.leans.length - 1;
  }
  const s2 = df > 0 ? ss / df : 0;
  const means = keys.map(([, v]) => mean(v.leans)), gm = mean(means);
  const tau2 = Math.max(0, means.reduce((s, x) => s + (x - gm) ** 2, 0) / Math.max(means.length - 1, 1) - mean(keys.map(([, v]) => s2 / v.leans.length)));
  const factors = {};
  for (const [key, v] of keys) {
    const k = tau2 + s2 / v.leans.length > 0 ? tau2 / (tau2 + s2 / v.leans.length) : 0;
    factors[key] = { factor: r3(Math.exp(k * mean(v.leans))), ads: v.ads, pages: v.leans.length, tests: v.tests.size };
  }
  return { factors, tau2, s2 };
}

// leave one test out
const loo = [];
for (const t of TESTS) {
  const { factors } = fit(rows.filter((r) => r.test !== t));
  for (const r of rows.filter((r) => r.test === t)) {
    const f = factors[r.key]?.factor ?? 1;
    loo.push({ ...r, f, after: r.y - Math.log(f), insideBefore: r.price >= r.low && r.price <= r.high, insideAfter: r.price >= r.low * f && r.price <= r.high * f });
  }
}
const score = (rs) => ({
  ads: rs.length,
  median_miss_before: r1(median(rs.map((r) => Math.abs(r.y)))),
  median_miss_after: r1(median(rs.map((r) => Math.abs(r.after)))),
  inside_before: r1(mean(rs.map((r) => (r.insideBefore ? 1 : 0)))),
  inside_after: r1(mean(rs.map((r) => (r.insideAfter ? 1 : 0)))),
});
const bandOf = (y) => (y <= 2014 ? "2006-14" : y <= 2021 ? "2015-21" : "2022-25");
const all = score(loo), hit = score(loo.filter((r) => r.f !== 1));
const bands = Object.fromEntries(["2006-14", "2015-21", "2022-25"].map((b) => [b, score(loo.filter((r) => bandOf(r.year) === b))]));
const rule = {
  pooled_falls_015: r3(all.median_miss_before - all.median_miss_after) >= 0.15,
  keyed_falls_05: r3(hit.median_miss_before - hit.median_miss_after) >= 0.5,
  no_band_worse_01: Object.values(bands).every((b) => r3(b.median_miss_after - b.median_miss_before) <= 0.1),
  coverage_78_88: all.inside_after >= 78 && all.inside_after <= 88,
};
const full = fit(rows);
const top = Object.entries(full.factors).sort((a, b) => Math.abs(Math.log(b[1].factor)) - Math.abs(Math.log(a[1].factor))).slice(0, 15);
const out = {
  ads: rows.length,
  keyed_ads: rows.filter((r) => r.key).length,
  leave_one_test_out: { all, keyed: hit, bands },
  rule,
  adopt: Object.values(rule).every(Boolean),
  fit_on_all: { keys: Object.keys(full.factors).length, tau: r3(Math.sqrt(full.tau2)), s: r3(Math.sqrt(full.s2)) },
  largest: Object.fromEntries(top),
  viewed: "Dec 22, 2026",
  source: "model/trim_calibrate.mjs, on the 32 unpicked fresh tests' ads; plan in model/trim_factor_check.md",
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  if (!out.adopt) throw new Error("the rule didn't pass: nothing written");
  market.trim_factors = full.factors;
  const { largest: _l, ...check } = out;
  market.trim_factor_check = check;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log(`stored ${Object.keys(full.factors).length} trim factors as market.trim_factors`);
}
