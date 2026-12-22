// Writes public/data/market_live.json: the part of market.json the app reads outside the About page (the
// engine's factors, the pooled fresh-test numbers and the few test records the home and value pages quote).
// market.json keeps every test's full record (about 90% of its size, more with every test) for the About page
// and the model/*_check.mjs scripts; the home page, the Value page and the price model's worker load this file
// instead. Run after anything writes market.json; test/engine.test.mjs fails if this file is out of date.
//   node model/build_market_live.mjs
import fs from "node:fs";

// test records the app quotes outside About (the estimator's collector note, the home page's numbers)
const KEEP = ["collector_check", "fresh_check", "carscom_check", "listing_check"];
export const marketLive = (m) =>
  Object.fromEntries(
    Object.entries(m)
      .filter(([k]) => !k.endsWith("_check") || KEEP.includes(k))
      .map(([k, v]) => (k === "model_calibration" ? [k, { viewed: v?.viewed }] : [k, v]))
  );

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const dir = new URL("../public/data/", import.meta.url).pathname;
  const out = marketLive(JSON.parse(fs.readFileSync(dir + "market.json", "utf8")));
  fs.writeFileSync(dir + "market_live.json", JSON.stringify(out));
  console.log(`market_live.json: ${Object.keys(out).length} keys, ${fs.statSync(dir + "market_live.json").size} bytes (market.json ${fs.statSync(dir + "market.json").size})`);
}
