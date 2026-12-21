// State factors (Dec 21, evening, before the thirty-seventh fresh test).
//
// Why: on every unpicked fresh test's ads, priced as the site stands, the asks leaned by state in a way the 2021
// listings' own state effect doesn't carry: our estimates ran 3-7% low in Iowa, Minnesota, Illinois and
// Wisconsin and 4-10% high in North Carolina, Colorado, Washington and Oregon. Model corrections can't fix that.
//
// The factor: each search page's lean (median log of our estimate over the ask), then for each state with 3 or
// more pages the mean of its pages' leans less the median page lean, shrunk toward zero the way the model
// corrections are (empirical Bayes: k = tau^2 / (tau^2 + s^2 / pages), tau the spread between states, s the
// spread of pages within one), and the factor is exp(-k x lean). Each ad once, flagged collector cars out, asks
// under 0.4 or over 2.5 times our estimate left out. A leave-one-test-out check reports how it does on each
// test's ads with the factors fit on the others (held out it was a small gain: median miss 8.9% -> 8.7%, mean
// 12.1% -> 12.0%, better on 20 of 28 tests). It joins the site only through a fresh test's planned rule
// (the thirty-seventh).
//
//   node model/state_calibrate.mjs           (prints the fit)
//   node model/state_calibrate.mjs --write   (stores it as market.state_factors)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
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
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const { state_factors: _sf, ...site } = market;
const e = new Estimator(main, meta, ret, msrp, site);
e.factors = () => [{ baseline: 0 }];
e.whatIf = () => [];
e.valueCurve = () => [];

// the unpicked fresh tests, as model/fresh_pooled.mjs pools them
const TESTS = ["carscom", "fresh", "third", "fourth", "fifth", "sixth", "tenth", "eleventh", "twelfth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "twentieth", "twentyfirst", "twentyfourth", "twentyfifth", "twentysixth", "twentyseventh", "twentyeighth", "twentyninth", "thirtieth", "thirtyfirst", "thirtysecond", "thirtythird", "thirtyfourth", "thirtyfifth", "thirtysixth", "thirtyseventh"];
const rows = [], seen = new Set();
for (const t of TESTS) {
  const f = here + t + "_listings.csv";
  if (!fs.existsSync(f)) continue;
  for (const l of fs.readFileSync(f, "utf8").trim().split("\n").slice(1)) {
    const [make, model, year, trim, miles, price, state] = l.split(",");
    const key = [make, model, year, miles, price].join("|").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (collectorCheck(make, model, trim || "")) continue;
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = withTrim({ manufacturer: make, model, trim: (trim || "").split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
    const r = e.estimate(inputs, 0);
    if (r.collector || !(r.estimate > 0)) continue;
    const ratio = +price / r.estimate;
    if (ratio < 0.4 || ratio > 2.5) continue;
    rows.push({ test: t, state, page: `${t}|${make}|${model}|${l.split(",")[7] || ""}`, y: Math.log(r.estimate / +price) });
  }
}
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const variance = (a) => {
  const m = mean(a);
  return mean(a.map((x) => (x - m) ** 2));
};
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
const MIN_PAGES = 3;
const fit = (rs) => {
  const pages = new Map();
  for (const r of rs) pages.set(r.page, [...(pages.get(r.page) || []), r]);
  const leans = [...pages.values()].map((p) => ({ state: p[0].state, lean: median(p.map((r) => r.y)) }));
  const mid = median(leans.map((p) => p.lean));
  const by = new Map();
  for (const p of leans) by.set(p.state, [...(by.get(p.state) || []), p.lean]);
  const big = [...by.values()].filter((v) => v.length >= MIN_PAGES);
  const s2 = mean(big.map(variance)), nBar = mean(big.map((v) => v.length));
  const tau2 = Math.max(1e-6, variance(big.map(mean)) - s2 / nBar);
  const factors = {}, detail = {};
  for (const [st, v] of by) {
    if (v.length < MIN_PAGES) continue;
    const k = tau2 / (tau2 + s2 / v.length), lean = k * (mean(v) - mid);
    factors[st] = r3(Math.exp(-lean));
    detail[st] = { pages: v.length, lean: r3(mean(v) - mid), shrink: r3(k) };
  }
  return { factors, detail, tau: r3(Math.sqrt(tau2)), s: r3(Math.sqrt(s2)) };
};
const all = fit(rows);
// leave one test out: each test's ads with the factors fit on the others
const loo = [];
for (const t of [...new Set(rows.map((r) => r.test))]) {
  const f = fit(rows.filter((r) => r.test !== t)).factors;
  for (const r of rows.filter((r) => r.test === t)) loo.push({ ...r, before: Math.abs(r.y), after: Math.abs(r.y + Math.log(f[r.state] ?? 1)) });
}
const tests = [...new Set(loo.map((r) => r.test))];
const better = tests.filter((t) => {
  const s = loo.filter((r) => r.test === t);
  return median(s.map((r) => r.after)) < median(s.map((r) => r.before));
}).length;
const out = {
  factors: all.factors,
  detail: all.detail,
  tau: all.tau,
  s: all.s,
  min_pages: MIN_PAGES,
  ads: rows.length,
  pages: new Set(rows.map((r) => r.page)).size,
  leave_one_test_out: {
    ads: loo.length,
    median_miss_before: r1(median(loo.map((r) => r.before))),
    median_miss_after: r1(median(loo.map((r) => r.after))),
    mean_miss_before: r1(mean(loo.map((r) => r.before))),
    mean_miss_after: r1(mean(loo.map((r) => r.after))),
    tests_better: better,
    tests: tests.length,
  },
  viewed: "Dec 2026",
  source: "model/state_calibrate.mjs, on every unpicked fresh test's ads through the thirty-sixth",
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.state_factors = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.state_factors");
}
