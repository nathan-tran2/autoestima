// Checks that the in-browser engine matches the Python training code.
// Run with: npm test  (fixtures are written by model/train.py and model/fixtures.py)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareModel, predict, shap, expectedValue } from "../src/engine/gbm.js";
import { NewPrice } from "../src/engine/msrp.js";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, NeedsNewPrice } from "../src/engine/estimator.js";
import { buildRow, withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";

const data = (f) => JSON.parse(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));

const part = (f) => {
  const b = fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const index = data("model.json");
const rawMain = { ...index, trees: decodeTrees(await bin(index.bin)) };
const retIndex = data("retention.json");
const rawRet = { ...retIndex, trees: decodeTrees(await bin(retIndex.bin)) };
const meta = data("meta.json");
const msrp = data("msrp.json");
const rows = fixture("check_rows.json");
const main = prepareModel(rawMain);
const ret = prepareModel(rawRet);

test("main model matches LightGBM in Python", () => {
  let worst = 0;
  for (const r of rows) worst = Math.max(worst, Math.abs(predict(main, r) - r.pred_main));
  assert.ok(worst < 1e-4, `max difference ${worst}`);
});

test("retention model matches LightGBM in Python", () => {
  let worst = 0;
  for (const r of rows) worst = Math.max(worst, Math.abs(predict(ret, r) - r.pred_ret));
  assert.ok(worst < 1e-4, `max difference ${worst}`);
});

test("blend of the two matches the Python test predictions", () => {
  let worst = 0;
  for (const r of rows) {
    const w = r.blend_w;
    const m = predict(main, r);
    const p = r.log_msrp == null ? m : w * (predict(ret, r) + r.log_msrp) + (1 - w) * m;
    worst = Math.max(worst, Math.abs(p - r.pred));
  }
  assert.ok(worst < 1e-4, `max difference ${worst}`);
});

test("blend weights match training", () => {
  const e = new Estimator(rawMain, meta, rawRet, msrp);
  for (const r of rows.slice(0, 200)) assert.ok(Math.abs(e.blendWeight(r) - r.blend_w) < 1e-9);
});

test("SHAP values add up to the prediction", () => {
  const ev = expectedValue(main);
  for (const r of rows.slice(0, 5)) {
    const s = shap(main, r).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(ev + s - predict(main, r)) < 1e-4);
  }
});

test("new-price lookup matches model/msrp_join.py", () => {
  const np = new NewPrice(msrp);
  const bad = [];
  for (const c of fixture("msrp_cases.json")) {
    const key = np.match(c.make, c.model);
    const p = np.price(key, c.year);
    const got = key ? [key.join("|"), p.price, p.gap] : null;
    const want = c.key ? [c.key.join("|"), c.price, c.gap] : null;
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push({ c, got });
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

const est = new Estimator(rawMain, meta, rawRet, msrp);
const car = (o) => ({ year: 2016, odometer: 15000, condition: "excellent", title_status: "clean", state: "ca", ...o });

test("exotics with a known new price use the retention model", () => {
  const r = est.estimate(car({ manufacturer: "lamborghini", model: "Huracan" }));
  assert.equal(r.mode, "retention");
  assert.equal(r.support.level, "collector"); // flagged: today's exotic prices don't follow the 2021 data
  assert.equal(r.collector.kind, "make");
  assert.ok(r.new_price.price > 150000);
  assert.ok(r.estimate > 80000 && r.estimate < r.new_price.price * 1.2, `estimate ${r.estimate}`);
  assert.ok(r.low < r.estimate && r.estimate < r.high);
});

test("brand corrections only apply to cars priced from their new price alone", () => {
  const sum = (r) => Math.log(r.factors[0].baseline + 1) + r.factors.slice(1).reduce((a, f) => a + f.shap, 0);
  const r = est.estimate(car({ manufacturer: "maserati", model: "Ghibli" }));
  assert.equal(r.mode, "retention");
  assert.ok(meta.brand_offsets.offsets.maserati < 0);
  const row = est.row(car({ manufacturer: "maserati", model: "Ghibli" }));
  assert.ok(Math.abs(est.logPredict(row) - (predict(ret, row) + row.log_msrp + meta.brand_offsets.offsets.maserati)) < 1e-12);
  const camry = est.row(car({ manufacturer: "toyota", model: "camry" }));
  assert.equal(est.brandOffset(camry) !== 0 && est.mode(camry) === "retention", false);
});

test("a 2017 Acura NSX is no longer priced like a regular Acura", () => {
  // as of 2021, the market our listings come from (real asks: $122k-$140k; the old model said ~$35k)
  const row = buildRow(car({ manufacturer: "acura", model: "nsx", year: 2017, odometer: 5000 }), meta, 2021, est.newPrices);
  const v = est.predictRow(row);
  assert.ok(v > 90000, `estimate ${v}`);
});

test("cars with no listings and no new price ask for the MSRP", () => {
  assert.throws(() => est.estimate(car({ manufacturer: "koenigsegg", model: "Regera", year: 2019 })), NeedsNewPrice);
  const r = est.estimate(car({ manufacturer: "koenigsegg", model: "Regera", year: 2019, msrp: 1900000 }));
  assert.equal(r.new_price.source, "you");
  assert.ok(r.estimate > 500000);
});

test("the market factor scales today's estimate, range and curve together", () => {
  const market = { factor: 0.9, as_of: "test", listings_months: "April–May 2021", index_listings: 200, index_now: 180 };
  const e2 = new Estimator(rawMain, meta, rawRet, msrp, market);
  const c = car({ manufacturer: "honda", model: "civic", year: 2016, odometer: 70000, asking_price: 12000 });
  const a = est.estimate(c), b = e2.estimate(c);
  for (const k of ["estimate", "low", "high"]) assert.ok(Math.abs(b[k] - a[k] * 0.9) <= 1, k);
  assert.ok(Math.abs(b.curve.at(-1).value - a.curve.at(-1).value * 0.9) <= 1);
  assert.ok(b.deal.ratio > a.deal.ratio); // the same asking price looks pricier against a lower market
  assert.match(b.notes[0], /−10% for the Manheim/);
});

test("a brand group's present-day factor stacks on the index move, for that group only", () => {
  const market = { factor: 0.9, as_of: "test", listings_months: "April–May 2021", groups: { jp: { label: "Japanese", factor: 1.2 } } };
  const e2 = new Estimator(rawMain, meta, rawRet, msrp, market);
  const honda = car({ manufacturer: "honda", model: "civic", year: 2016, odometer: 70000 });
  const ford = car({ manufacturer: "ford", model: "focus", year: 2016, odometer: 70000 });
  assert.ok(Math.abs(e2.estimate(honda).estimate - est.estimate(honda).estimate * 0.9 * 1.2) <= 1);
  assert.ok(Math.abs(e2.estimate(ford).estimate - est.estimate(ford).estimate * 0.9) <= 1);
  assert.match(e2.estimate(honda).notes[0], /\+20% for Japanese brands/);
  const fv = e2.futureValue(honda, 3), fv0 = est.futureValue(honda, 3);
  assert.ok(Math.abs(fv.now - fv0.now * 1.08) <= 2);
});

test("ordinary cars still blend both models", () => {
  const r = est.estimate(car({ manufacturer: "toyota", model: "camry", year: 2015, odometer: 80000, state: "nc" }));
  assert.equal(r.mode, "blend");
  assert.equal(r.support.level, "high");
  assert.ok(r.estimate > 6000 && r.estimate < 20000, `estimate ${r.estimate}`);
  const f = r.factors.slice(1);
  assert.ok(f.length > 0 && f.every((x) => Number.isFinite(x.shap)));
});

test("collector rule: exotics, the 911/Cayman/GT-R lines and track trims are flagged, everyday sports cars aren't", () => {
  const f = (mk, md, tr = "") => collectorCheck(mk, md, tr)?.kind ?? null;
  assert.equal(f("ferrari", "california t"), "make");
  assert.equal(f("porsche", "911 carrera"), "family");
  assert.equal(f("porsche", "cayman"), "family");
  assert.equal(collectorCheck("porsche", "cayman", "", { frozen: true }), null); // added after the Autotrader test
  assert.equal(f("nissan", "gt-r"), "family");
  assert.equal(f("chevrolet", "camaro", "ZL1"), "trim");
  assert.equal(f("chevrolet", "camaro zl1"), "trim");
  assert.equal(f("ford", "mustang", "Shelby GT350R"), "trim");
  assert.equal(f("dodge", "challenger srt hellcat"), "trim");
  for (const [mk, md, tr] of [["chevrolet", "camaro", "2SS"], ["ford", "mustang", "GT Premium"], ["mazda", "mx-5 miata", "Club"], ["bmw", "m3", ""], ["porsche", "cayenne", "GTS"], ["porsche", "cayenne", "Turbo S"], ["toyota", "camry", "XSE"]])
    assert.equal(f(mk, md, tr), null, `${mk} ${md} ${tr}`);
});

test("a flagged car gets no deal label even with an asking price", () => {
  const market = data("market.json");
  const e = new Estimator(rawMain, meta, rawRet, msrp, market);
  const r = e.estimate(withTrim(car({ manufacturer: "chevrolet", model: "camaro", trim: "ZL1", year: 2017, asking_price: 60000 }), meta));
  assert.equal(r.deal, undefined);
  assert.equal(r.collector.label, "ZL1");
  const plain = e.estimate(withTrim(car({ manufacturer: "chevrolet", model: "camaro", trim: "2SS", year: 2017, asking_price: 30000 }), meta));
  assert.ok(plain.deal && !plain.collector);
  const snap = e.estimate(withTrim(car({ manufacturer: "porsche", model: "911", year: 2015 }), meta)).collector.snapshot;
  assert.ok(snap.ads >= 3 && snap.low < snap.high && snap.trims > 1 && !snap.trim);
  const gt3 = e.estimate(withTrim(car({ manufacturer: "porsche", model: "911", trim: "GT3", year: 2015 }), meta)).collector.snapshot;
  assert.ok(gt3.trim === "GT3" && gt3.trims === 1 && gt3.low >= snap.low && gt3.ads < snap.ads);
});

// The same 500 test cars, rebuilt from their raw listing fields by the browser's row builder.
// Fields a listing left blank are skipped here: for a typed car the site fills those from the
// model's typical specs on purpose, which Python's held-out rows don't do.
test("fully specified listings rebuilt in the browser get Python's features and prediction", () => {
  const COLS = ["manufacturer", "model", "condition", "fuel", "title_status", "transmission", "drive", "type", "paint_color", "state"];
  const full = rows.filter((r) => COLS.every((c) => r[c] && r[c] !== "unknown") && r.cylinders != null && r.odometer != null && r.model in (meta.models_by_make[r.manufacturer] || {}));
  assert.ok(full.length >= 150, `only ${full.length} fully specified rows`);
  let worst = 0;
  for (const r of full) {
    const inputs = { year: 2021 - r.age, odometer: r.odometer, cylinders: r.cylinders };
    for (const c of COLS) inputs[c] = r[c];
    const b = { ...buildRow(inputs, meta, 2021, null), log_msrp: r.log_msrp ?? NaN, msrp_gap: r.msrp_gap ?? NaN };
    for (const c of [...COLS, "model1", "model2"]) assert.equal(b[c], r[c], `${c} for ${r.manufacturer} ${r.model}`);
    for (const c of ["age", "odometer", "miles_per_year", "cylinders"]) {
      const same = r[c] == null ? Number.isNaN(b[c]) : Math.abs(b[c] - r[c]) < 1e-6; // blank in Python is NaN here
      assert.ok(same, `${c} for ${r.manufacturer} ${r.model}: ${b[c]} vs ${r[c]}`);
    }
    const m = predict(main, b);
    const p = r.log_msrp == null ? m : r.blend_w * (predict(ret, b) + r.log_msrp) + (1 - r.blend_w) * m;
    worst = Math.max(worst, Math.abs(p - r.pred));
  }
  assert.ok(worst < 1e-4, `max difference ${worst} over ${full.length} cars`);
});

test("a make's own correction multiplies the estimate and is named in the notes", () => {
  const market = data("market.json");
  const { make_factors, ...without } = market;
  const withF = new Estimator(rawMain, meta, rawRet, msrp, { ...without, make_factors: { nissan: { factor: 0.8, models: 9 } } });
  const plain = new Estimator(rawMain, meta, rawRet, msrp, without);
  const c = withTrim(car({ manufacturer: "nissan", model: "rogue", year: 2019 }), meta);
  const a = withF.estimate(c), b = plain.estimate(c);
  assert.ok(Math.abs(a.estimate / b.estimate - 0.8) < 0.001, `${a.estimate} vs ${b.estimate}`);
  assert.ok(Math.abs(a.low / b.low - 0.8) < 0.01 && Math.abs(a.high / b.high - 0.8) < 0.01);
  assert.equal(a.market.make.factor, 0.8);
  assert.equal(b.market.make, null);
  assert.match(a.notes[0], /−20% for Nissan itself/);
  // other makes are untouched
  const t = withTrim(car({ manufacturer: "toyota", model: "camry", year: 2019 }), meta);
  assert.equal(withF.estimate(t).estimate, plain.estimate(t).estimate);
});

test("a model's own correction finds its base model through a trim, longest name first", () => {
  const market = data("market.json");
  const { model_factors, ...without } = market;
  const mf = { "nissan|rogue": { factor: 0.9, ads: 10, pages: 2 }, "nissan|rogue sport": { factor: 0.8, ads: 12, pages: 2 } };
  const withF = new Estimator(rawMain, meta, rawRet, msrp, { ...without, model_factors: mf });
  const plain = new Estimator(rawMain, meta, rawRet, msrp, without);
  const sport = withTrim(car({ manufacturer: "nissan", model: "rogue sport", trim: "SV", year: 2019 }), meta);
  const a = withF.estimate(sport), b = plain.estimate(sport);
  assert.ok(Math.abs(a.estimate / b.estimate - 0.8) < 0.001, `${a.estimate} vs ${b.estimate}`);
  assert.equal(a.market.model.factor, 0.8);
  assert.match(a.notes[0], /−20% for this model, from 12 of its dealer ads we priced/);
  const rogue = withTrim(car({ manufacturer: "nissan", model: "rogue", year: 2019 }), meta);
  assert.ok(Math.abs(withF.estimate(rogue).estimate / plain.estimate(rogue).estimate - 0.9) < 0.001);
  const altima = withTrim(car({ manufacturer: "nissan", model: "altima", year: 2019 }), meta);
  assert.equal(withF.estimate(altima).estimate, plain.estimate(altima).estimate);
  assert.equal(plain.estimate(altima).market.model, null);
});

test("the model lookup treats spelling variants as one name", async () => {
  const { normModel } = await import("../src/engine/estimator.js");
  assert.equal(normModel("F-150 XLT"), "f150 xlt");
  assert.equal(normModel("cr-v"), normModel("crv"));
  assert.equal(normModel("mazda 3"), "mazda3");
  assert.equal(normModel("Town & Country"), normModel("town and country"));
  assert.equal(normModel("town and country"), "town country");
  const market = data("market.json");
  const { model_factors, ...without } = market;
  const withF = new Estimator(rawMain, meta, rawRet, msrp, { ...without, model_factors: { "ford|f-150": { factor: 0.9, ads: 5, pages: 1 } } });
  const plain = new Estimator(rawMain, meta, rawRet, msrp, without);
  const f150 = withTrim(car({ manufacturer: "ford", model: "f150", year: 2018 }), meta);
  assert.ok(Math.abs(withF.estimate(f150).estimate / plain.estimate(f150).estimate - 0.9) < 0.001);
});


test("a model's measured spread widens its range around the same middle, and only its range", () => {
  const market = data("market.json");
  const { model_factors, ...without } = market;
  const mk = (spread) => new Estimator(rawMain, meta, rawRet, msrp, { ...without, model_factors: { "ford|f-250": { factor: 1.0, ads: 20, pages: 2, ...(spread ? { spread } : {}) } } });
  const truck = withTrim(car({ manufacturer: "ford", model: "f-250", year: 2018, odometer: 90000 }), meta);
  const a = mk(null).estimate(truck), b = mk(1.4).estimate(truck);
  assert.equal(a.estimate, b.estimate);
  const half = (r) => Math.log(r.high / r.low) / 2, mid = (r) => (Math.log(r.high) + Math.log(r.low)) / 2;
  assert.ok(Math.abs(half(b) / half(a) - 1.4) < 0.01);
  assert.ok(Math.abs(mid(b) - mid(a)) < 0.001);
  // other models are untouched
  const camry = withTrim(car({ manufacturer: "toyota", model: "camry", year: 2018 }), meta);
  assert.deepEqual([mk(1.4).estimate(camry).low, mk(1.4).estimate(camry).high], [mk(null).estimate(camry).low, mk(null).estimate(camry).high]);
  // the stored fit never narrows a range and stays within its cap
  for (const f of Object.values(model_factors)) if (f.spread != null) assert.ok(f.spread > 1 && f.spread <= 1.5);
});

test("the notes say when a model's range is widened for its spread", () => {
  const market = data("market.json");
  const { model_factors, ...without } = market;
  const e = new Estimator(rawMain, meta, rawRet, msrp, { ...without, model_factors: { "ford|f-250": { factor: 1.0, ads: 20, pages: 2, spread: 1.4 } } });
  const truck = withTrim(car({ manufacturer: "ford", model: "f-250", year: 2018 }), meta);
  assert.match(e.estimate(truck).notes.join(" "), /widened 40% more for this model/);
  const camry = withTrim(car({ manufacturer: "toyota", model: "camry", year: 2018 }), meta);
  assert.doesNotMatch(e.estimate(camry).notes.join(" "), /more for this model/);
});

test("a corrected model's range uses its own sd: same middle, narrower, and only for that model", () => {
  const market = data("market.json");
  const { model_factors, ...without } = market;
  const mk = (range_sd) => new Estimator(rawMain, meta, rawRet, msrp, { ...without, model_factors: { "toyota|camry": { factor: 1.0, ads: 20, pages: 3, ...(range_sd != null ? { range_sd } : {}) } } });
  const camry = withTrim(car({ manufacturer: "toyota", model: "camry", year: 2018 }), meta);
  const a = mk(null).estimate(camry), b = mk(0.07).estimate(camry);
  assert.equal(a.estimate, b.estimate);
  const half = (r) => Math.log(r.high / r.low) / 2, mid = (r) => (Math.log(r.high) + Math.log(r.low)) / 2;
  assert.ok(half(b) < half(a));
  assert.ok(Math.abs(mid(b) - mid(a)) < 0.002);
  assert.match(b.notes.join(" "), /a little less for this model/);
  assert.doesNotMatch(a.notes.join(" "), /a little less for this model/);
  // a model with no correction keeps the general sd
  const civic = withTrim(car({ manufacturer: "honda", model: "civic", year: 2018 }), meta);
  assert.deepEqual([mk(0.07).estimate(civic).low, mk(0.07).estimate(civic).high], [mk(null).estimate(civic).low, mk(null).estimate(civic).high]);
  // the stored fit narrows, never widens
  for (const f of Object.values(model_factors)) if (f.range_sd != null) assert.ok(f.range_sd >= 0 && f.range_sd <= market.factor_sd);
});

test("market.recent_range widens only its model years' range, and nothing when it isn't set", () => {
  const market = data("market.json");
  const { recent_range: _rr, ...without } = market;
  const plain = new Estimator(rawMain, meta, rawRet, msrp, without);
  const wide = new Estimator(rawMain, meta, rawRet, msrp, { ...without, recent_range: { from: 2020, until: 2021, extra_sd: 0.1 } });
  const car = (year) => ({ manufacturer: "toyota", model: "camry", year, odometer: 60000, state: "nc", title_status: "clean" });
  const width = (e, y) => {
    const r = e.estimate(car(y), 0);
    return Math.log(r.high / r.low);
  };
  for (const y of [2020, 2021]) assert.ok(width(wide, y) > width(plain, y) + 1e-6, `${y} should widen`);
  for (const y of [2018, 2019, 2022]) assert.ok(Math.abs(width(wide, y) - width(plain, y)) < 1e-9, `${y} should not change`);
  assert.equal(wide.estimate(car(2021), 0).estimate, plain.estimate(car(2021), 0).estimate);
});

test("market.mileage_factor lowers only cars past its mileage, more for older years, and nothing when unset", () => {
  const market = data("market.json");
  const { mileage_factor: _mf, ...without } = market;
  const plain = new Estimator(rawMain, meta, rawRet, msrp, without);
  const mf = { from_miles: 100000, cap_miles: 300000, per_100k: -0.05, per_100k_older: -0.1, before: 2015 };
  const with_ = new Estimator(rawMain, meta, rawRet, msrp, { ...without, mileage_factor: mf });
  const car = (year, odometer) => ({ manufacturer: "toyota", model: "camry", year, odometer, state: "nc", title_status: "clean" });
  const ratio = (y, m) => with_.estimate(car(y, m), 0).estimate / plain.estimate(car(y, m), 0).estimate;
  assert.ok(Math.abs(ratio(2018, 60000) - 1) < 0.002, "no change under the mileage");
  assert.ok(Math.abs(ratio(2018, 200000) - Math.exp(-0.05)) < 0.003, "main years: per_100k for each 100k past");
  assert.ok(Math.abs(ratio(2010, 200000) - Math.exp(-0.1)) < 0.003, "older years: per_100k_older");
  assert.ok(Math.abs(ratio(2010, 500000) - ratio(2010, 300000)) < 0.003, "capped");
  assert.match(with_.estimate(car(2010, 200000), 0).notes.join(" "), /for 200,000 miles/);
  assert.doesNotMatch(plain.estimate(car(2010, 200000), 0).notes.join(" "), /miles, from how cars past/);
});

test("market.state_factors moves only cars in its states, and nothing when unset", () => {
  const market = data("market.json");
  const { state_factors: _sf, ...without } = market;
  const plain = new Estimator(rawMain, meta, rawRet, msrp, without);
  const with_ = new Estimator(rawMain, meta, rawRet, msrp, { ...without, state_factors: { factors: { ia: 1.05, nc: 0.95 }, viewed: "Dec 2026" } });
  const car = (state) => ({ manufacturer: "toyota", model: "camry", year: 2018, odometer: 60000, state, title_status: "clean" });
  const ratio = (st) => with_.estimate(car(st), 0).estimate / plain.estimate(car(st), 0).estimate;
  assert.ok(Math.abs(ratio("ia") - 1.05) < 0.002, "raised in IA");
  assert.ok(Math.abs(ratio("nc") - 0.95) < 0.002, "lowered in NC");
  assert.ok(Math.abs(ratio("tx") - 1) < 0.002, "no factor, no change");
  assert.match(with_.estimate(car("nc"), 0).notes.join(" "), /for cars in NC/);
  assert.doesNotMatch(plain.estimate(car("nc"), 0).notes.join(" "), /for cars in/);
});

test("market_live.json is up to date with market.json and prices every car the same", async () => {
  const { marketLive } = await import("../model/build_market_live.mjs");
  const full = data("market.json"), live = data("market_live.json");
  assert.deepEqual(live, JSON.parse(JSON.stringify(marketLive(full))), "run node model/build_market_live.mjs");
  const a = new Estimator(rawMain, meta, rawRet, msrp, full), b = new Estimator(rawMain, meta, rawRet, msrp, live);
  for (const e of [a, b]) (e.whatIf = () => []), (e.valueCurve = () => []);
  const cars = [
    { manufacturer: "honda", model: "civic", year: 2018, odometer: 60000, state: "nc", condition: "good" },
    { manufacturer: "ford", model: "f-150", trim: "XLT", year: 2012, odometer: 160000, state: "ia" },
    { manufacturer: "kia", model: "K5", year: 2023, odometer: 20000 },
    { manufacturer: "ford", model: "Mustang Mach-E", year: 2022, odometer: 30000 },
    { manufacturer: "toyota", model: "tacoma", year: 2023, odometer: 30000, state: "tx" },
    { manufacturer: "porsche", model: "911", trim: "GT3", year: 2015, odometer: 26000 },
  ];
  for (const c of cars) {
    const x = a.estimate(withTrim({ title_status: "clean", ...c }, meta), 5), y = b.estimate(withTrim({ title_status: "clean", ...c }, meta), 5);
    assert.deepEqual(y, x, `${c.year} ${c.model}`);
  }
});
