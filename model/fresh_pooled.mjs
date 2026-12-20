// All four fresh dealer-ad tests together (Dec 18 Cars.com, Dec 19, Dec 20 and Dec 20 night Autotrader),
// for the home page's headline. Each test alone swings a lot with which 14-17 models it happened to pick
// (a typical miss of 11.8%, 17.8%, 9.1% and 16.1%), so the headline uses all of them. Estimates are the same in
// every version tested (only the range changed), so this re-prices the ads with the current engine.
// The paste step is simulated as in the test scripts: each ad's estimate scaled by the median ratio of
// the next 3 ads on its page (pages with 4 or more ads).
//
//   node model/fresh_pooled.mjs            (prints)
//   node model/fresh_pooled.mjs --write    (stores it in public/data/market.json as fresh_pooled)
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
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json");
const { make_factors: _makeFactors, ...asTested } = market; // as this check ran: before the make correction (model/make_calibrate.mjs)
const e = new Estimator({ ...idx, trees: decodeTrees(await bin(idx.bin)) }, meta, { ...ri, trees: decodeTrees(await bin(ri.bin)) }, data("msrp.json"), asTested);
e.factors = () => [{ baseline: 0 }]; // only values are needed
e.whatIf = () => [];
e.valueCurve = () => [];

const read = (f, test, pageOf) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
    return { test, price: +price, inputs, page: pageOf({ make, model, year, city }) };
  });
const cars = [
  ...read("carscom_listings.csv", "Cars.com, Dec 18", (c) => `${c.year} ${c.make} ${c.model}`),
  ...read("fresh_listings.csv", "Autotrader, Dec 19", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...read("third_listings.csv", "Autotrader, Dec 20", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...read("fourth_listings.csv", "Autotrader, Dec 20 night", (c) => `${c.make} ${c.model} · ${c.city}`),
];
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
for (const c of cars) {
  const r = e.estimate(c.inputs, 0);
  Object.assign(c, { est: r.estimate, d: Math.log(r.estimate / c.price), collector: !!r.collector });
}
const ok = cars.filter((c) => !c.collector);
const pasted = [];
for (const p of new Set(ok.map((c) => c.page))) {
  const pg = ok.filter((c) => c.page === p);
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    const ratios = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((r) => r > 0.4 && r < 2.5);
    if (ratios.length < 3) return;
    pasted.push({ test: c.test, before: Math.abs(c.d), after: Math.abs(Math.log((c.est * median(ratios)) / c.price)) });
  });
}
const summary = (rows, ps) => ({ ads: rows.length, median_miss: r1(median(rows.map((c) => Math.abs(c.d)))), pasted: { ads: ps.length, before: r1(median(ps.map((p) => p.before))), after: r1(median(ps.map((p) => p.after))) } });
const out = {
  ...summary(ok, pasted),
  tests: Object.fromEntries([...new Set(ok.map((c) => c.test))].map((t) => [t, summary(ok.filter((c) => c.test === t), pasted.filter((p) => p.test === t))])),
};
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.fresh_pooled = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.fresh_pooled");
}
