import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, keyOf, buildEpa, merge, aliasesOf } from "../model/export_epa_mpg.mjs";

const CSV = `barrels08,city08,comb08,highway08,make,model,year,atvType,baseModel,evMotor
1,29,34,41,Toyota,Camry,2019,,Camry,
1,22,26,32,Toyota,Camry,2019,,Camry,
1,51,52,53,Toyota,Camry Hybrid LE,2019,Hybrid,Camry,"88 kW, 650V"
1,58,56,53,Toyota,Prius,2019,Hybrid,Prius,
1,19,22,25,Ford,F150 Pickup 2WD,2019,,F150 Pickup,
1,18,20,23,Ford,F150 Pickup 4WD,2019,FFV,F150 Pickup,
1,138,130,123,Tesla,Model 3 Long Range,2019,EV,Model 3,
1,15,17,21,Ram,1500 4WD,2019,,1500,
1,16,19,22,Chevrolet,Silverado 2WD,2019,,Silverado,
1,28,30,34,Honda,CR-V AWD,2019,,CR-V,
`;

test("EPA rows parse, including quoted commas", () => {
  const rows = parseCsv(CSV);
  assert.equal(rows.length, 11);
  assert.equal(rows[3][9], "88 kW, 650V");
});

test("EPA names map to the new-price table's spelling", () => {
  assert.deepEqual(keyOf("Ford", "F150 Pickup"), ["ford", "f 150"]);
  assert.deepEqual(keyOf("Honda", "CR-V"), ["honda", "cr v"]);
  assert.deepEqual(keyOf("Ram", "1500"), ["dodge", "ram pickup 1500"]);
  assert.deepEqual(keyOf("Mercedes-Benz", "C-Class"), ["mercedes benz", "c class"]);
  assert.deepEqual(keyOf("MINI", "Cooper Hardtop 2 door"), ["mini", "cooper"]);
  assert.deepEqual(keyOf("MINI", "Cooper S 5 Doors"), ["mini", "cooper s"]);
  assert.deepEqual(keyOf("Jeep", "New Wrangler Unlimited 4WD"), ["jeep", "wrangler unlimited"]);
  assert.deepEqual(keyOf("Ram", "ProMaster City"), ["dodge", "promaster city"]);
});

test("gas, hybrid and EV versions stay apart; medians across trims", () => {
  const t = buildEpa(parseCsv(CSV));
  assert.deepEqual(t.toyota.camry["2019"], [26, 37, 0]); // median of the two gas trims
  assert.deepEqual(t.toyota["camry hybrid"]["2019"], [51, 53, 0]);
  assert.deepEqual(t.toyota.prius["2019"], [58, 53, 0]); // hybrid-only model keeps its name
  assert.deepEqual(t.tesla["model 3"]["2019"], [138, 123, 1]);
  assert.deepEqual(t.ford["f 150"]["2019"], [19, 24, 0]);
  assert.ok(t.dodge["ram pickup 1500"]["2019"]);
});

test("merging keeps old years and fills newer ones under old names", () => {
  const old = { chevrolet: { "silverado 1500": { 2017: [16, 22, 0] } }, toyota: { camry: { 2017: [24, 33, 0] } } };
  const { table } = merge(old, buildEpa(parseCsv(CSV)));
  assert.deepEqual(table.chevrolet["silverado 1500"]["2017"], [16, 22, 0]);
  assert.deepEqual(table.chevrolet["silverado 1500"]["2019"], [16, 22, 0]);
  assert.deepEqual(table.toyota.camry["2017"], [24, 33, 0]);
  assert.deepEqual(table.toyota.camry["2019"], [26, 37, 0]);
  assert.ok(table.chevrolet.silverado["2019"]);
});

test("EPA names also count under the site's names", () => {
  assert.deepEqual(aliasesOf("chevrolet", "silverado c15"), ["silverado 1500"]);
  assert.deepEqual(aliasesOf("chevrolet", "tahoe k1500"), ["tahoe"]);
  assert.deepEqual(aliasesOf("gmc", "yukon c1500 xl"), ["yukon xl"]);
  assert.deepEqual(aliasesOf("honda", "civic 4dr"), ["civic"]);
  assert.deepEqual(aliasesOf("bmw", "330i xdrive"), ["330i", "3 series"]);
  assert.deepEqual(aliasesOf("mercedes benz", "c 300 4matic"), ["c 300", "c class"]);
  assert.deepEqual(aliasesOf("lexus", "rx 350"), ["rx"]);
  assert.deepEqual(aliasesOf("tesla", "model 3 long range"), ["model 3"]);
  assert.deepEqual(aliasesOf("toyota", "camry"), []);
  assert.deepEqual(aliasesOf("toyota", "camry hybrid le"), ["camry hybrid"]);
  assert.deepEqual(aliasesOf("ford", "c max hybrid"), ["c max"]);
});
