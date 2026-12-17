// Checks that the in-browser engine matches the Python training code.
// Run with: npm test  (fixtures are written by model/train.py and model/fixtures.py)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareModel, predict, shap, expectedValue } from "../src/engine/gbm.js";
import { NewPrice } from "../src/engine/msrp.js";
import { Estimator, NeedsNewPrice } from "../src/engine/estimator.js";
import { buildRow } from "../src/engine/features.js";

const data = (f) => JSON.parse(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));

const index = data("model.json");
const rawMain = { ...index, trees: Array.from({ length: index.parts }, (_, i) => data(`model-${i}.json`).trees).flat() };
const rawRet = data("retention.json");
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

test("ordinary cars still blend both models", () => {
  const r = est.estimate(car({ manufacturer: "toyota", model: "camry", year: 2015, odometer: 80000, state: "nc" }));
  assert.equal(r.mode, "blend");
  assert.ok(r.estimate > 6000 && r.estimate < 20000, `estimate ${r.estimate}`);
  const f = r.factors.slice(1);
  assert.ok(f.length > 0 && f.every((x) => Number.isFinite(x.shap)));
});
