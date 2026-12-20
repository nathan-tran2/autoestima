// Make-level correction to the present-day move (Dec 20, 2026, overnight).
//
// Why: the brand-group factor for Japanese makes (+34%, model/present_check.mjs) was fit on 25 Edmunds
// model-year averages, 19 of them Toyotas and Hondas and only 2 Nissans. Across all four fresh dealer-ad
// tests, every Nissan and Infiniti model came out high (Murano 7% up to Armada 60%), so the Toyota-heavy
// factor was lifting Nissans that haven't held their value the same way. Audi, Ford, Jeep and others
// sit off their group's factor too, by less.
//
// What it fits: one factor per make, on top of the index, brand-group and body-type moves. Evidence is
// per model (each model counts once, however many ads it has), from every dealer-price set we have, all
// already spent as tests: the Edmunds Raleigh averages the group factors came from, the 155 Edmunds
// dealer ads, and the four fresh tests (Cars.com Dec 18, Autotrader Dec 19, Dec 20 and Dec 20 night).
// A model's lean is the median log(asking / estimate) over its rows. A make's correction is the mean of
// its models' leans, shrunk toward no correction by how much makes really differ (between-make spread)
// against how noisy one model's lean is (between-model spread within a make), empirical Bayes:
//   k = tau^2 / (tau^2 + s^2 / n_models),   factor = exp(k * mean lean).
// A make with one model moves a little; a make with seven models that all lean one way moves most of
// the way. Makes outside every set get no correction.
//
// Checked before use by leaving one model out at a time: its make's factor refit without it, then its
// ads priced. That's the closest thing on spent data to a new model of a known make. The result is
// stored with the factors; a fifth fresh test, planned before collecting (model/fifth_check.mjs), checked
// the correction on models none of these sets used: 15.8% typical miss with it, 19.7% without.
//
// After that test, the factors were refit the same way with the fifth test's ads added (Dec 20, late
// night). The factors that test checked are kept in market.json as make_calibration.previous (and in
// fifth_check.make_factors_version), so the fifth test still reproduces.
//
//   node model/make_calibrate.mjs            (prints the fit and the leave-one-model-out check)
//   node model/make_calibrate.mjs --write    (stores market.make_factors and market.make_calibration)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => {
  const b = fs.readFileSync(dir + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json"), msrp = data("msrp.json");
const { make_factors: _old, make_calibration: _oldc, model_factors: _mdl, ...baseMarket } = market; // estimates before any make or model correction
const e = new Estimator({ ...idx, trees: decodeTrees(await bin(idx.bin)) }, meta, { ...ri, trees: decodeTrees(await bin(ri.bin)) }, msrp, baseMarket);
e.factors = () => [{ baseline: 0 }]; // only values and ranges are needed
e.whatIf = () => [];
e.valueCurve = () => [];

const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r1 = (x) => Math.round(x * 1000) / 10;

// dealer ads: the same inputs the test scripts typed in
const ads = (f, src, pageOf) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = withTrim({ manufacturer: make, model, trim: (trim || "").split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
    return { src, make, model, price: +price, inputs, page: pageOf({ make, model, year, city }), ad: true };
  });
// Edmunds Raleigh averages: one row per model year, as model/present_check.mjs priced them
const raleigh = fs.readFileSync(here + "edmunds_raleigh.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, list, miles] = l.split(",");
  return { src: "Edmunds Raleigh averages", make, model, price: +list, inputs: { manufacturer: make, model, year: +year, odometer: +miles, state: "nc", title_status: "clean" }, page: `${make} ${model} raleigh`, ad: false };
});
const rows = [
  ...raleigh,
  ...ads("edmunds_listings.csv", "Edmunds dealer ads", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...ads("carscom_listings.csv", "Cars.com, Dec 18", (c) => `${c.year} ${c.make} ${c.model}`),
  ...ads("fresh_listings.csv", "Autotrader, Dec 19", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...ads("third_listings.csv", "Autotrader, Dec 20", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...ads("fourth_listings.csv", "Autotrader, Dec 20 night", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...ads("fifth_listings.csv", "Autotrader, Dec 20 late night", (c) => `${c.make} ${c.model} · ${c.city}`),
];
for (const r of rows) {
  const out = e.estimate(r.inputs, 0);
  Object.assign(r, { est: out.estimate, low: out.low, high: out.high, collector: !!out.collector, y: Math.log(r.price / out.estimate) });
}
const ok = rows.filter((r) => !r.collector && r.est > 0);

// per model: median lean over all its rows
const modelLeans = (rs) => {
  const m = {};
  for (const r of rs) (m[`${r.make}|${r.model}`] ||= { make: r.make, model: r.model, ys: [] }).ys.push(r.y);
  return Object.values(m).map((x) => ({ ...x, lean: median(x.ys), n: x.ys.length }));
};

// empirical-Bayes make factors from a list of model leans
function fit(models) {
  const byMake = {};
  for (const m of models) (byMake[m.make] ||= []).push(m.lean);
  // s^2: spread of model leans around their make's mean, pooled over makes with 2+ models
  let ss = 0, df = 0;
  for (const ls of Object.values(byMake)) {
    if (ls.length < 2) continue;
    const mu = mean(ls);
    ss += ls.reduce((a, x) => a + (x - mu) ** 2, 0);
    df += ls.length - 1;
  }
  const s2 = df ? ss / df : 0.04;
  // tau^2: spread of make means around zero beyond what s^2 / n explains
  const makes = Object.entries(byMake).map(([make, ls]) => ({ make, n: ls.length, mean: mean(ls) }));
  const tau2 = Math.max(0, mean(makes.map((m) => m.mean ** 2 - s2 / m.n)));
  const factors = {};
  for (const m of makes) {
    const k = tau2 / (tau2 + s2 / m.n);
    factors[m.make] = { factor: r3(Math.exp(k * m.mean)), models: m.n, raw: r3(Math.exp(m.mean)), shrink: r3(k) };
  }
  return { factors, s2, tau2 };
}

const all = modelLeans(ok);
const full = fit(all);

// leave one model out: refit without it, price its ads with its make's factor
const scored = [];
for (const m of all) {
  const f = fit(all.filter((x) => x !== m)).factors[m.make]?.factor ?? 1;
  for (const r of ok.filter((r) => r.ad && r.make === m.make && r.model === m.model)) {
    const inside = (g) => r.price >= r.low * g && r.price <= r.high * g;
    scored.push({ src: r.src, before: Math.abs(r.y), after: Math.abs(r.y - Math.log(f)), in_before: inside(1), in_after: inside(f) });
  }
}
const summary = (s) => ({
  ads: s.length,
  median_miss_before: r1(median(s.map((x) => x.before))),
  median_miss_after: r1(median(s.map((x) => x.after))),
  in_range_before: r1(mean(s.map((x) => +x.in_before))),
  in_range_after: r1(mean(s.map((x) => +x.in_after))),
});
const fresh = scored.filter((x) => x.src !== "Edmunds dealer ads" && x.src !== "Edmunds Raleigh averages");
const check = {
  all_ads: summary(scored),
  fresh_ads: summary(fresh),
  by_set: Object.fromEntries([...new Set(scored.map((x) => x.src))].map((s) => [s, summary(scored.filter((x) => x.src === s))])),
};

console.log("model leans (log asking/estimate), by make:");
const byMake = {};
for (const m of all) (byMake[m.make] ||= []).push(m);
for (const [mk, ms] of Object.entries(byMake).sort((a, b) => full.factors[a[0]].factor - full.factors[b[0]].factor))
  console.log(
    mk.padEnd(14),
    String(full.factors[mk].factor).padEnd(6),
    `(raw ${full.factors[mk].raw}, k ${full.factors[mk].shrink})`.padEnd(24),
    ms.map((m) => `${m.model} ${Math.round((Math.exp(m.lean) - 1) * 100)}%`).join(", "),
  );
console.log(`s = ${r3(Math.sqrt(full.s2))} between models in a make, tau = ${r3(Math.sqrt(full.tau2))} between makes`);
console.log("leave one model out:", JSON.stringify(check, null, 1));

if (process.argv.includes("--write")) {
  // the fit the fifth test checked, kept for About and for reproducing that test
  const old = market.make_calibration;
  const prev = old && { sets: old.sets ?? "Edmunds Raleigh averages, Edmunds dealer ads and the first four fresh tests", factors: Object.fromEntries(Object.entries(market.make_factors || {}).map(([k, v]) => [k, v.factor])), models: old.models, rows: old.rows, s: old.s, tau: old.tau, leave_one_model_out: old.leave_one_model_out };
  market.make_factors = full.factors;
  market.make_calibration = {
    sets: "Edmunds Raleigh averages, Edmunds dealer ads and all five fresh tests",
    previous: market.make_calibration?.previous ?? prev,
    method: "Empirical-Bayes make factors on per-model leans from every dealer-price set (model/make_calibrate.mjs)",
    models: all.length,
    rows: ok.length,
    s: r3(Math.sqrt(full.s2)),
    tau: r3(Math.sqrt(full.tau2)),
    leave_one_model_out: check,
  };
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.make_factors and market.make_calibration");
}
