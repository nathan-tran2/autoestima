// Unit tests for the non-model logic: deal labels, row building, value smoothing, recommendations.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildRow, dealTier, matchModel, newPriceFor, nonIncreasing, withTrim } from "../src/engine/features.js";
import { NewPrice } from "../src/engine/msrp.js";
import { buildProfile, believable, recommend, scoreListing } from "../src/engine/recommend.js";

const meta = JSON.parse(fs.readFileSync(new URL("../public/data/meta.json", import.meta.url)));
const listings = JSON.parse(fs.readFileSync(new URL("../public/data/listings.json", import.meta.url)));
const np = new NewPrice(JSON.parse(fs.readFileSync(new URL("../public/data/msrp.json", import.meta.url))));

test("deal tiers follow the price / estimate ratio", () => {
  // spread: log(price / estimate) at the 5/10/25/50/75/90/95th percentiles
  const sp = [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3];
  assert.equal(dealTier(7000, 10000, sp).tier, "S"); // log 0.7 = -0.36, below the 5th percentile
  assert.equal(dealTier(7900, 10000, sp).tier, "A"); // -0.24: 5th-10th
  assert.equal(dealTier(8500, 10000, sp).tier, "B"); // -0.16: 10th-25th
  assert.equal(dealTier(10400, 10000, sp).tier, "C");
  assert.equal(dealTier(11500, 10000, sp).tier, "D"); // 0.14: 75th-90th, inside the likely range
  assert.equal(dealTier(12500, 10000, sp).tier, "F"); // 0.22: above the 90th
  assert.equal(dealTier(11500, 10000, sp).percentile, 81);
  assert.equal(dealTier(0, 10000).tier, null);
  assert.equal(dealTier(5000, 0).tier, null);
});

test("value smoothing never goes up and keeps the average", () => {
  const raw = [30000, 26000, 27000, 22000, 23000, 23500, 18000];
  const s = nonIncreasing(raw);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1] + 1e-9);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  assert.ok(Math.abs(sum(s) - sum(raw)) < 1e-6);
  assert.deepEqual(nonIncreasing([5, 4, 3]), [5, 4, 3]);
});

test("model names map onto names the model knows", () => {
  assert.equal(matchModel("toyota", "camry", meta), "camry");
  assert.equal(matchModel("toyota", "camry le", meta), "camry le");
  assert.equal(matchModel("toyota", "not a real model", meta), "other");
});

test("trims and Land Rover names become Craigslist spellings", () => {
  assert.equal(withTrim({ manufacturer: "toyota", model: "Camry", trim: "SE" }, meta).model, "Camry SE");
  const lr = withTrim({ manufacturer: "land rover", model: "Range Rover Sport" }, meta);
  assert.equal(lr.manufacturer, "rover");
  assert.equal(lr.model, "sport");
});

test("rows fill blanks from the model's typical specs", () => {
  const r = buildRow({ manufacturer: "toyota", model: "camry", year: 2015, odometer: 60000 }, meta, 2021);
  assert.equal(r.age, 6);
  assert.equal(r.miles_per_year, 10000);
  assert.notEqual(r.type, "unknown");
  assert.notEqual(r.drive, "unknown");
  assert.ok(Number.isNaN(r.log_msrp)); // no new-price table passed
  const e = buildRow({ manufacturer: "tesla", model: "model 3", year: 2019, odometer: 20000, fuel: "electric", cylinders: 4 }, meta, 2021);
  assert.ok(Number.isNaN(e.cylinders)); // EVs don't have cylinders
});

test("a typed new price wins over the table", () => {
  assert.equal(newPriceFor({ manufacturer: "acura", model: "nsx", year: 2017, msrp: "$185,000" }, np).price, 185000);
  assert.equal(newPriceFor({ manufacturer: "acura", model: "nsx", year: 2017 }, np).price, 156000);
  assert.equal(newPriceFor({ manufacturer: "koenigsegg", model: "regera", year: 2019 }, np), null);
});

test("implausible listings stay out of recommendations", () => {
  assert.equal(believable({ price: 900, deal_ratio: 1, model: "camry" }), false);
  assert.equal(believable({ price: 15000, deal_ratio: 0.3, model: "camry" }), false);
  assert.equal(believable({ price: 15000, deal_ratio: 1, model: "other" }), false);
  assert.equal(believable({ price: 15000, deal_ratio: 1, model: "camry", odometer: 60000 }), true);
  assert.equal(believable({ price: 15000, deal_ratio: 1, model: "camry" }), false); // no mileage
  assert.equal(believable({ price: 29950, deal_ratio: 0.56, model: "silverado 1500", odometer: 2142 }), false); // too far under
  assert.equal(believable({ price: 900, deal_ratio: 0.1, model: "camry", source: "user" }), true); // your own listing
  assert.equal(believable({ price: 18999, deal_ratio: 0.62, model: "f-250 xlt", odometer: 123456 }), false); // placeholder miles
  assert.equal(believable({ price: 18999, deal_ratio: 0.9, model: "f-250 xlt", odometer: 999999 }), false);
});

test("a new visitor gets a varied set of real deals", () => {
  const out = recommend(listings, buildProfile([], null), [], 24);
  assert.equal(out.length, 24);
  const perModel = {};
  for (const c of out) {
    const k = `${c.manufacturer}|${c.model}`;
    perModel[k] = (perModel[k] || 0) + 1;
    assert.ok(c.price >= 5000);
    assert.ok(["S", "A", "B"].includes(c.deal_tier));
  }
  assert.ok(Math.max(...Object.values(perModel)) <= 2);
});

test("quiz answers steer the feed", () => {
  const prefs = { makes: ["toyota"], types: ["pickup"], budget: { min: 15000, max: 35000 } };
  const p = buildProfile([], prefs);
  assert.equal(p.cold_start, false);
  const out = recommend(listings, p, [], 12);
  const toyotas = out.filter((c) => c.manufacturer === "toyota").length;
  assert.ok(toyotas >= 6, `only ${toyotas} Toyotas`);
  const [hi] = scoreListing({ manufacturer: "toyota", model: "tacoma", body: "pickup", price: 25000, deal_tier: "A" }, p);
  const [lo] = scoreListing({ manufacturer: "kia", model: "rio", body: "hatchback", price: 6000, deal_tier: "A" }, p);
  assert.ok(hi > lo);
});

test("older activity counts less than recent activity", () => {
  const now = new Date("2026-12-01");
  const ev = (make, daysAgo) => ({ kind: "view", at: new Date(now - daysAgo * 864e5).toISOString(), car: { manufacturer: make, price: 20000 } });
  const p = buildProfile([...Array(5)].map(() => ev("honda", 90)).concat([...Array(3)].map(() => ev("mazda", 1))), null, now);
  assert.equal(p.makes[0].value, "mazda");
});

test("the paste step pulls part way toward the ads, further with more ads, all the way for collector cars", async () => {
  const { pastePull, pastedValue } = await import("../src/lib/paste.js");
  const n0 = JSON.parse(fs.readFileSync(new URL("../public/data/market.json", import.meta.url))).paste?.n0;
  assert.ok(n0 > 0);
  assert.ok(pastePull(3, n0) > 0 && pastePull(3, n0) < 1);
  assert.ok(pastePull(10, n0) > pastePull(3, n0));
  assert.equal(pastePull(3, n0, true), 1);
  assert.equal(pastePull(3, undefined), 1);
  assert.equal(pastedValue(20000, 1.2, 1), 24000);
  assert.equal(pastedValue(20000, 1.2, 0), 20000);
  const v = pastedValue(20000, 1.2, 0.5);
  assert.ok(v > 20000 && v < 24000);
});

test("the pasted range scales with the car's own range when the stored fit has k, else uses the fixed range", async () => {
  const { pastedRange } = await import("../src/lib/paste.js");
  const k = { k: 1, q10: -0.2, q90: 0.2 }, fixed = { q10: -0.2, q90: 0.15 };
  const [a, b] = pastedRange(20000, k, 0.1), [c, d] = pastedRange(20000, k, 0.3);
  assert.ok(Math.abs(Math.log(b / a) / 2 - 0.1) < 1e-9 && Math.abs(Math.log(d / c) / 2 - 0.3) < 1e-9);
  assert.ok(Math.abs(Math.log(a * b) / 2 - Math.log(20000)) < 1e-9);
  const [e, f] = pastedRange(20000, fixed, 0.3);
  assert.ok(Math.abs(e - 20000 * Math.exp(-0.2)) < 1e-6 && Math.abs(f - 20000 * Math.exp(0.15)) < 1e-6);
  assert.deepEqual(pastedRange(20000, { k: 1, q10: -0.2, q90: 0.2 }, null), [20000 * Math.exp(-0.2), 20000 * Math.exp(0.2)]);
  assert.equal(pastedRange(0, k, 0.1), null);
  // the fourteenth test's rule took k back out; if it's ever stored again, it should be a sane multiple
  const stored = JSON.parse(fs.readFileSync(new URL("../public/data/market.json", import.meta.url))).paste;
  if (stored.k != null) assert.ok(stored.k > 0.5 && stored.k < 1.5);
  assert.ok(stored.q10 < 0 && stored.q90 > 0);
});

test("home.json is up to date with listings.json, and its hero deals match the full catalog's", async () => {
  const { buildHome, catalogOf, withGap, HERO } = await import("../src/lib/catalog.js");
  const listings = JSON.parse(fs.readFileSync(new URL("../public/data/listings.json", import.meta.url)));
  const stored = JSON.parse(fs.readFileSync(new URL("../public/data/home.json", import.meta.url)));
  assert.deepEqual(stored, buildHome(listings), "run node model/build_home.mjs");
  const all = withGap(listings);
  const mine = (id, price, estimate) => ({ id, source: "user", manufacturer: "honda", model: "civic", family: "Honda|Civic", body: "sedan", price, estimate, deal_gap: estimate - price, odometer: 50000, year: 2018 });
  for (const my of [[], [mine(9e6, 9000, 30000)], [mine(9e6 + 1, 9000, 9100), mine(9e6 + 2, 5000, 40000)], [mine(9e6 + 3, 20000, 60000), mine(9e6 + 4, 21000, 70000), mine(9e6 + 5, 8000, 8000)]]) {
    const fast = catalogOf([...my, ...stored.hero], { ...HERO, page: 0 }).items.map((r) => r.id);
    const full = catalogOf([...my, ...all], { ...HERO, page: 0 }).items.map((r) => r.id);
    assert.deepEqual(fast, full);
    assert.equal(fast.length, HERO.page_size);
  }
});

test("the age factor applies to model years before market.age_factor.before only", async () => {
  const { Estimator } = await import("../src/engine/estimator.js");
  const { currentYear } = await import("../src/engine/features.js");
  const market = JSON.parse(fs.readFileSync(new URL("../public/data/market.json", import.meta.url)));
  const af = market.age_factor;
  if (!af) return; // none stored
  const at = (year) => Estimator.prototype.ageFactor.call({ market }, { age: Math.max(currentYear() - year, 0) });
  assert.equal(at(af.before - 1), af.factor);
  assert.equal(at(2008), af.factor);
  assert.equal(at(af.before), 1);
  assert.equal(at(currentYear() + 1), 1);
  assert.equal(Estimator.prototype.ageFactor.call({ market: {} }, { age: 20 }), 1);
});

test("corrections for models the listings don't know and for reborn nameplates have their own keys", async () => {
  const { Estimator } = await import("../src/engine/estimator.js");
  const ck = (row) => Estimator.prototype.correctionKey.call({ market: { reborn: { "chevrolet|trailblazer": 2021 } } }, row);
  assert.equal(ck({ manufacturer: "ford", model: "other", input_model: "maverick", model_year: 2023 }), "ford|maverick");
  assert.equal(ck({ manufacturer: "ford", model: "other", input_model: "other", model_year: 2023 }), null);
  assert.equal(ck({ manufacturer: "chevrolet", model: "trailblazer", input_model: "trailblazer", model_year: 2022 }), "chevrolet|trailblazer@2021");
  assert.equal(ck({ manufacturer: "chevrolet", model: "trailblazer", input_model: "trailblazer", model_year: 2006 }), null);
  assert.equal(ck({ manufacturer: "toyota", model: "camry", input_model: "camry", model_year: 2018 }), null);
  // the row keeps the typed name and year out of its own keys (they aren't model features)
  const meta = JSON.parse(fs.readFileSync(new URL("../public/data/meta.json", import.meta.url)));
  const e = Object.create(Estimator.prototype);
  Object.assign(e, { meta, newPrices: null });
  const row = e.row({ manufacturer: "ford", model: "Maverick", year: 2023, odometer: 30000, state: "tx", title_status: "clean" });
  assert.equal(row.model, "other");
  assert.equal(row.input_model, "maverick");
  assert.ok(!Object.keys(row).includes("input_model") && !Object.keys(row).includes("model_year"));
  // a trim joined to the name ("Trailblazer LT", "Maverick XLT") keeps the name as typed for the key, as the
  // refit keys it (the nineteenth test found the site lost it)
  for (const [model, trim, year, key] of [["Trailblazer", "LT", 2021, "chevrolet|trailblazer@2021"], ["Maverick", "XLT", 2024, "ford|maverick"]]) {
    const r = e.row(withTrim({ manufacturer: model === "Maverick" ? "ford" : "chevrolet", model, trim, year, odometer: 40000, state: "tx", title_status: "clean" }, meta));
    assert.equal(ck(r), key);
  }
});

test("a model's newest years use their own correction when it has one", async () => {
  const { Estimator } = await import("../src/engine/estimator.js");
  const market = { newer: { from: 2022 }, reborn: {}, model_factors: { "toyota|tundra": { factor: 1.07 }, "toyota|tundra@2022+": { factor: 0.83, ads: 12 }, "honda|civic": { factor: 0.95 } } };
  const e = Object.create(Estimator.prototype);
  e.market = market;
  e.modelKeys = { toyota: [{ key: "tundra", norm: "tundra" }], honda: [{ key: "civic", norm: "civic" }] };
  e.newerKeys = { toyota: [{ key: "tundra", norm: "tundra" }] };
  const row = (mk, model, y) => {
    const r = { manufacturer: mk, model };
    Object.defineProperty(r, "input_model", { value: model, enumerable: false });
    Object.defineProperty(r, "model_year", { value: y, enumerable: false });
    return r;
  };
  assert.equal(e.modelFactorFor(row("toyota", "tundra sr5", 2024)).factor, 0.83);
  assert.equal(e.modelFactorFor(row("toyota", "tundra sr5", 2024)).newer_from, 2022);
  assert.equal(e.modelFactorFor(row("toyota", "tundra", 2019)).factor, 1.07);
  // no newest-years key: the model's main correction
  assert.equal(e.modelFactorFor(row("honda", "civic", 2024)).factor, 0.95);
  // newest-years corrections off: the main one again
  e.market = { ...market, newer: null };
  assert.equal(e.modelFactorFor(row("toyota", "tundra", 2024)).factor, 1.07);
});
