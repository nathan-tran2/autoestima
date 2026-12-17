// The "paste a listing" parser on realistic ad text.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseListing } from "../src/lib/parseListing.js";

const veh = JSON.parse(fs.readFileSync(new URL("../public/data/vehicles.json", import.meta.url)));
const makes = Object.keys(veh);
const fams = (mk) => (veh[mk] || []).map((f) => ({ label: f.label, trims: Object.keys(f.trims || {}) }));
const parse = (t) => parseListing(t, makes, fams);

test("a typical Craigslist title", () => {
  const r = parse("2016 Honda Civic EX - 85k miles, clean title - $11,500 obo");
  assert.equal(r.year, "2016");
  assert.equal(r.manufacturer, "honda");
  assert.equal(r.model, "Civic");
  assert.equal(r.odometer, "85000");
  assert.equal(r.asking, "11500");
  assert.equal(r.title_status, "clean");
});

test("nicknames, dashes and body text", () => {
  const r = parse("FOR SALE: 2012 Chevy Silverado 1500 LT crew cab. Odometer: 142,300. Runs great, good condition. Asking 13,900 firm.");
  assert.equal(r.manufacturer, "chevrolet");
  assert.equal(r.model, "Silverado");
  assert.equal(r.odometer, "142300");
  assert.equal(r.asking, "13900");
  assert.equal(r.condition, "good");
  const c = parse("2018 honda crv touring 40000 mi $21k");
  assert.equal(c.model, "CR-V");
  assert.equal(c.asking, "21000");
});

test("rebuilt and salvage titles", () => {
  const r = parse("2015 Toyota Camry SE rebuilt title, 98,000 miles, $8,200");
  assert.equal(r.title_status, "rebuilt");
  assert.equal(r.accident_history, "major");
  assert.equal(r.model, "Camry");
});

test("exotics and multi-word makes", () => {
  const r = parse("2016 Lamborghini Huracan LP610-4, 8,200 miles, $189,900");
  assert.equal(r.manufacturer, "lamborghini");
  assert.equal(r.model, "Huracan");
  assert.equal(r.odometer, "8200");
  assert.equal(r.asking, "189900");
  const lr = parse("2014 Land Rover Range Rover Sport HSE 61k miles $27,500");
  assert.equal(lr.manufacturer, "rover");
  assert.equal(lr.model, "Range Rover Sport");
});

test("text with nothing useful returns nothing", () => {
  assert.deepEqual(parse("hello, is this still available?"), {});
});
