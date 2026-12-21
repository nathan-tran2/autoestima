// High-mileage factor (Dec 21, evening, before the thirty-fifth fresh test).
//
// Why: on the fresh tests' ads our estimates ran high on cars past about 100,000 miles, and more so on cars
// from before 2015: on the five older-car tests' 343 ads the median lean (log of our estimate over the ask)
// was about +7% at 120-180k miles and +13% past 180k; on the 2015-21 random draws about +4% at 120-180k and
// +7% past 180k. Model-level corrections can't fix this (for older cars, leaving each page out of its own
// model's correction made them worse), so this is one factor on mileage.
//
// The factor: log factor = slope x (miles past 100,000, up to 300,000) / 100,000, one slope for model years
// before 2015 and one from 2015 on (Estimator.mileageFactor). Each slope is the 0.005 step that makes the mean
// absolute miss smallest on every unpicked fresh test's ads (each ad once, flagged collector cars out, asks
// under 0.4 or over 2.5 times our estimate left out of the fit, as in model/model_calibrate.mjs), priced as
// the site stands without it. A leave-one-test-out check reports how it does on each test's ads with the
// slopes fit on the others. Starting at 100,000 miles did better held out than 60, 80, 120 or 150 thousand.
// Held out it is a small gain: on ads past 100k the mean miss drops about 0.2 points (14.6% to 14.4%) and the median for
// pre-2015 cars about 1 point, better on 14 of 20 tests with 10+ such ads. It joins the site only through a fresh test's planned rule (the thirty-fifth).
//
//   node model/mileage_calibrate.mjs           (prints the fit)
//   node model/mileage_calibrate.mjs --write   (stores it as market.mileage_factor)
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
const { mileage_factor: _mf, ...site } = market;
const e = new Estimator(main, meta, ret, msrp, site);
e.factors = () => [{ baseline: 0 }];
e.whatIf = () => [];
e.valueCurve = () => [];

// the unpicked fresh tests, as model/fresh_pooled.mjs pools them
const TESTS = ["carscom", "fresh", "third", "fourth", "fifth", "sixth", "tenth", "eleventh", "twelfth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "twentieth", "twentyfirst", "twentyfourth", "twentyfifth", "twentysixth", "twentyseventh", "twentyeighth", "twentyninth", "thirtieth", "thirtyfirst", "thirtysecond", "thirtythird", "thirtyfourth"];
const FROM = 100000, CAP = 300000, BEFORE = 2015;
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
    rows.push({ test: t, older: +year < BEFORE, miles: +miles, y: Math.log(r.estimate / +price), x: Math.max(0, Math.min(+miles, CAP) - FROM) / 100000 });
  }
}
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const r1 = (x) => Math.round(x * 1000) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
// the slope (log factor per 100,000 miles past FROM) that makes the mean absolute miss smallest
const fitSlope = (rs) => {
  let best = null;
  for (let i = -80; i <= 20; i++) {
    const s = i / 200, mae = mean(rs.map((r) => Math.abs(r.y + s * r.x)));
    if (!best || mae < best.mae - 1e-12) best = { s, mae };
  }
  return best.s;
};
const fit = (rs) => ({ older: fitSlope(rs.filter((r) => r.older)), main: fitSlope(rs.filter((r) => !r.older)) });
const all = fit(rows);
const miss = (rs, sl) => r1(median(rs.map((r) => Math.abs(r.y + (sl ? (r.older ? sl.older : sl.main) * r.x : 0)))));
const lean = (rs) => r1(median(rs.map((r) => r.y)));
const past = rows.filter((r) => r.miles > FROM);

// leave one test out: each test's ads with the slopes fit on the others
const loo = [];
for (const t of [...new Set(rows.map((r) => r.test))]) {
  const sl = fit(rows.filter((r) => r.test !== t));
  for (const r of rows.filter((r) => r.test === t)) loo.push({ ...r, after: Math.abs(r.y + (r.older ? sl.older : sl.main) * r.x) });
}
const looPast = loo.filter((r) => r.miles > FROM);
const by = (rs, f) => Object.fromEntries([...new Set(rs.map(f))].map((k) => {
  const s = rs.filter((r) => f(r) === k);
  return [k, { ads: s.length, median_miss_before: r1(median(s.map((r) => Math.abs(r.y)))), median_miss_after: r1(median(s.map((r) => r.after))) }];
}));
const band = (r) => (r.miles <= 100000 ? "up to 100k" : r.miles <= 150000 ? "100-150k" : r.miles <= 200000 ? "150-200k" : "200k+");
const out = {
  from_miles: FROM,
  cap_miles: CAP,
  before: BEFORE,
  per_100k_older: all.older,
  per_100k: all.main,
  ads: rows.length,
  ads_past: past.length,
  ads_past_older: past.filter((r) => r.older).length,
  lean_past: { older: lean(past.filter((r) => r.older)), main: lean(past.filter((r) => !r.older)) },
  median_miss_past: { before: miss(past), after: miss(past, all) },
  leave_one_test_out: {
    ads_past: looPast.length,
    median_miss_before: r1(median(looPast.map((r) => Math.abs(r.y)))),
    median_miss_after: r1(median(looPast.map((r) => r.after))),
    mean_miss_before: r1(mean(looPast.map((r) => Math.abs(r.y)))),
    mean_miss_after: r1(mean(looPast.map((r) => r.after))),
    tests_better: [...new Set(looPast.map((r) => r.test))].filter((t) => { const s = looPast.filter((r) => r.test === t); return s.length >= 10 && mean(s.map((r) => r.after)) < mean(s.map((r) => Math.abs(r.y))); }).length,
    tests: [...new Set(looPast.map((r) => r.test))].filter((t) => looPast.filter((r) => r.test === t).length >= 10).length,
    all_ads: { before: r1(median(loo.map((r) => Math.abs(r.y)))), after: r1(median(loo.map((r) => r.after))) },
    older: by(looPast.filter((r) => r.older), band),
    main: by(looPast.filter((r) => !r.older), band),
  },
  viewed: "Dec 2026",
  source: "model/mileage_calibrate.mjs, on every unpicked fresh test's ads through the thirty-fourth",
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.mileage_factor = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.mileage_factor");
}
