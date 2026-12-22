// The "paste a listing" parser on realistic ad text.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseListing } from "../src/lib/parseListing.js";
import { splitAds } from "../src/lib/splitAds.js";
import { NEWER_NAMEPLATES } from "../src/lib/nameplates.js";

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

import { checkDigitOk, decodeVin, findVin, vinFields } from "../src/lib/vin.js";

test("VIN: found in text, check digit, form fields", () => {
  assert.equal(findVin("2003 accord, vin 1HGCM82633A004352, runs great"), "1HGCM82633A004352");
  assert.equal(findVin("call 91912345678901234 now"), null); // all digits: not a VIN
  assert.equal(findVin("no vin here"), null);
  assert.ok(checkDigitOk("1HGCM82633A004352"));
  assert.ok(!checkDigitOk("1HGCM82643A004352"));
  assert.deepEqual(
    vinFields({ BodyClass: "Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)", DriveType: "AWD/All-Wheel Drive", FuelTypePrimary: "Gasoline", EngineCylinders: "6", TransmissionStyle: "Automatic" }),
    { type: "SUV", drive: "4wd", fuel: "gas", cylinders: "6", transmission: "automatic" }
  );
  assert.deepEqual(vinFields({ BodyClass: "Pickup", DriveType: "4WD/4-Wheel Drive/4x4", FuelTypePrimary: "Diesel" }), { type: "pickup", drive: "4wd", fuel: "diesel" });
  assert.equal(vinFields({ FuelTypePrimary: "Electric", EngineCylinders: "" }).fuel, "electric");
});

test("VIN: decode answer becomes year/make/model/trim text", async () => {
  const fake = async () => ({ ok: true, json: async () => ({ Results: [{ ModelYear: "2014", Make: "LAND ROVER", Model: "Range Rover Sport", Trim: "HSE", BodyClass: "Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)" }] }) });
  const d = await decodeVin("SALWR2WF5EA123456", fake);
  assert.equal(d.text, "2014 Land Rover Range Rover Sport HSE");
  assert.equal(d.fields.type, "SUV");
  const bad = async () => ({ ok: true, json: async () => ({ Results: [{ ModelYear: "", Make: "" }] }) });
  await assert.rejects(decodeVin("SALWR2WF5EA123456", bad));
});

test("state from the listing text", () => {
  assert.equal(parse("2016 Honda Civic EX, 85k miles, $11,500, North Carolina").state, "nc");
  assert.equal(parse("2016 Honda Civic EX in Raleigh, NC. 85k miles").state, "nc");
  assert.equal(parse("2014 F-150 in West Virginia").state, "wv");
  assert.equal(parse("2015 Camry, runs ok, 90k miles").state, undefined); // "ok" isn't Oklahoma
  assert.equal(parse("2017 Ford F-150 XLT 4x4, 98k miles, $22,500, Raleigh NC").state, "nc");
  assert.equal(parse("2019 Camry SE 42,000 miles $19,995\nPlano TX 75024\nCall us").state, "tx");
  assert.equal(parse("2018 Accord Sport, 70k miles. Runs Great OK.").state, undefined);
  assert.equal(parse("2016 Honda Civic EX, 85k, clean title").state, undefined); // trims aren't states
});

// Text copied straight from a results page: one field per line, price drops, monthly payments and dealer
// distances mixed in (layouts as seen on Cars.com and Autotrader in Dec 2026; dealer names made up).
const CARSCOM = `Skip to Filters

$18,129

$1.5K
82,094 mi.
Est. $331/mo
Used 2019 Honda Civic Sport
Good Deal

Dealer A

4.7
Greensboro, NC (70 mi)
Check Availability

$14,910

$1.9K
102,390 mi.
Est. $273/mo
Used 2019 Honda Civic Sport
Great Deal
High Demand

Dealer B

4.8
Durham, NC (21 mi)
Check Availability

$12,894

125,772 mi.
Est. $236/mo
Certified 2019 Honda Civic LX
Great Deal`;
const AUTOTRADER = `Used
2019 Honda Civic
Sport
90K mi
Great Price
15,980
Est.
$232/mo.*
Dealer Fees Included
Dealer A
20 mi. away
Check Availability
Used
2019 Honda Civic
Sport
102K mi Mileage Value
Great Price
Price Drop -$1,964
14,910
Est.
$216/mo.*
Dealer A
20 mi. away
Check Availability`;

test("a pasted Cars.com results page: price above the title, drops and payments ignored", () => {
  const ads = splitAds(CARSCOM).map(parse);
  assert.deepEqual(ads.map((a) => [a.year, a.model, a.odometer, a.asking]), [
    ["2019", "Civic", "82094", "18129"],
    ["2019", "Civic", "102390", "14910"],
    ["2019", "Civic", "125772", "12894"],
  ]);
});

test("a pasted Autotrader results page: price below the title without a dollar sign, '90K mi'", () => {
  const ads = splitAds(AUTOTRADER).map(parse);
  assert.deepEqual(ads.map((a) => [a.year, a.trim, a.odometer, a.asking]), [
    ["2019", "Sport", "90000", "15980"],
    ["2019", "Sport", "102000", "14910"],
  ]);
});

test("ads typed one per line pass through unchanged", () => {
  const typed = "2019 Civic EX, 52k miles, $18,900\n2019 Honda Civic LX 61,000 mi $16,500";
  assert.deepEqual(splitAds(typed), ["2019 Civic EX, 52k miles, $18,900", "2019 Honda Civic LX 61,000 mi $16,500"]);
});

test("two short Cars.com cards with nothing after them still read price-first", () => {
  const two = "$18,129\n$1.5K\n82,094 mi.\nUsed 2019 Honda Civic Sport\n$14,910\n102,390 mi.\nUsed 2019 Honda Civic LX";
  assert.deepEqual(splitAds(two), ["2019 Honda Civic Sport, 82,094 miles, $18,129", "2019 Honda Civic LX, 102,390 miles, $14,910"]);
});

test("mileage never comes from a dollar amount", () => {
  assert.equal(parse("2019 Honda Civic 52k $15k").odometer, "52000");
  assert.equal(parse("2019 Honda Civic, no miles listed, $15k").odometer, undefined);
  assert.equal(parse("Price: $16,000. Miles: 52,000. Year: 2019. Honda Civic EX.").odometer, "52000");
});

test("a typed model without its make, and a price without a dollar sign", () => {
  const r = parse("2019 camry le 45k miles 18500");
  assert.equal(r.manufacturer, "toyota");
  assert.equal(r.model, "Camry");
  assert.equal(r.trim, "LE");
  assert.equal(r.odometer, "45000");
  assert.equal(r.asking, "18500");
  assert.equal(parse("2020 f-150 xlt 60,000 miles").manufacturer, "ford");
  assert.equal(parse("2018 rav4 40k").model, "RAV4");
  // the number after a state is a ZIP code, not a price; two bare numbers are ambiguous
  assert.equal(parse("2019 camry 45k miles Raleigh NC 27601").asking, undefined);
  assert.equal(parse("2019 camry 45000 18500").asking, undefined);
  assert.equal(parse("2016 civic 85000").asking, undefined);
  assert.equal(parse("2015 sierra 1500 slt 98k miles 24000").asking, "24000");
  // a Chevrolet Colorado isn't a car in Colorado, but one in Colorado is
  assert.equal(parse("2010 Chevy Colorado 4x4 120k miles").state, undefined);
  assert.equal(parse("2010 Chevy Colorado, 120k miles, Denver, Colorado").state, "co");
  // a word after the year that isn't a model sets nothing
  assert.equal(parse("2019 blue car, 45k miles").manufacturer, undefined);
});

test("a hyphenated trim beats the shorter one inside it", () => {
  assert.equal(parse("2017 Honda Accord EX-L Sedan, 62,000 miles, $18,500").trim, "EX-L");
  assert.equal(parse("2017 Honda Accord EX, 62,000 miles, $16,500").trim, "EX");
  assert.equal(parse("2012 Honda Civic LX 4dr Sedan 5A, 121,000 miles, $7,995").trim, "LX");
});

test("Craigslist's labeled title status, kilometers, and newer nameplates", () => {
  const c = parse("2014 BMW 328i xDrive - $9,800\nodometer: 98000\ntitle status: lien\ntransmission: automatic");
  assert.equal(c.title_status, "lien");
  assert.equal(c.odometer, "98000");
  const s = parse("2018 Ford Fusion SE\ntitle status: salvage\n54k miles $6,500");
  assert.equal(s.title_status, "salvage");
  assert.equal(s.accident_history, "major");
  const n = parse("Not salvage, never wrecked. 2017 Camry LE, title status: clean, 70k miles, $14,000");
  assert.equal(n.title_status, "clean");
  assert.notEqual(n.accident_history, "major");
  const k = parse("2016 Toyota Corolla LE 120,000 km $9,500");
  assert.equal(k.odometer, "74565");
  assert.equal(k.odometer_km, "120000");
  assert.equal(parse("2016 Corolla 80,000 miles (128,000 km) $9,500").odometer, "80000");
  // the route adds the newer nameplates to the menus' families, as the Model menu does
  const famsPlus = (mk) => [...fams(mk), ...(NEWER_NAMEPLATES[mk] || []).filter(([l]) => !fams(mk).some((f) => f.label.toLowerCase() === l.toLowerCase())).map(([label]) => ({ label, trims: [] }))];
  const t = parseListing("2022 Kia Telluride SX X-Line AWD | 31,250 mi | $39,995", makes, famsPlus);
  assert.equal(t.manufacturer, "kia");
  assert.equal(t.model, "Telluride");
  assert.equal(t.odometer, "31250");
});

test("two-digit model years, only before a make or model", () => {
  const a = parse("selling my 08 accord ex-l 180k runs good 4500 obo");
  assert.equal(a.year, "2008");
  assert.equal(a.manufacturer, "honda");
  assert.equal(a.model, "Accord");
  assert.equal(a.odometer, "180000");
  assert.equal(a.asking, "4500");
  assert.equal(parse("'15 Ford F-150 XLT, 98k miles, $19,500").year, "2015");
  assert.equal(parse("99 chevy silverado 250k $3000").year, "1999");
  assert.equal(parse("Camry with 22 inch rims, 120k miles, $8,000").year, undefined);
  assert.equal(parse("gets 35 mpg on the highway, civic 2016, 90k miles").year, "2016");
});
