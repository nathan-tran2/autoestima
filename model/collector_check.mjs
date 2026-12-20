// How the frozen model does on collector and exotic cars today, and the snapshot of current asking prices
// the app shows for them (src/engine/collector.js). Two samples of dealer ads, Dec 18 2026:
//   model/collector_dev.csv   Cars.com, nationwide: 911, Cayman, Corvette, Mustang, Camaro, Challenger, MX-5,
//                             M3, WRX, GT-R, 458, Huracan, Continental GT, Ghibli, California, 488, Gallardo, 570S
//   model/collector_test.csv  Autotrader, nationwide, other model years, sampled after the rule was written
// Nothing is fit here. Writes market.collector_check.
//   node model/collector_check.mjs
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => { const b = fs.readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json");
const { make_factors: _makeFactors, model_factors: _modelFactors, ...asTested } = market; // as this check ran: before the make correction (model/make_calibrate.mjs)
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const est = new Estimator(main, meta, ret, data("msrp.json"), asTested);

const load = (f) => fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
  const [make, model, year, trim, miles, price, state, source] = l.split(",");
  const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean" }, meta);
  const e = est.estimate(inputs, 0);
  return {
    make, model, year: +year, trim, price: +price, source,
    page: `${year} ${make} ${model}`,
    flag: collectorCheck(make, model, trim),
    frozen: collectorCheck(make, model, trim, { frozen: true }),
    d: Math.log(e.estimate / +price),
    inRange: +price >= e.low && +price <= e.high,
  };
});
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (x) => Math.round(x * 1000) / 10;
const score = (s) => s.length && {
  ads: s.length,
  pages: new Set(s.map((r) => r.page)).size,
  bias_pct: r1(Math.exp(median(s.map((r) => r.d))) - 1),
  mape_med: r1(median(s.map((r) => Math.abs(Math.exp(r.d) - 1)))),
  in_range: r1(s.filter((r) => r.inRange).length / s.length),
  off_30: r1(s.filter((r) => Math.abs(Math.exp(r.d) - 1) > 0.3).length / s.length),
};
const split = (rows, key) => ({ flagged: score(rows.filter((r) => r[key])), not_flagged: score(rows.filter((r) => !r[key])) });

const dev = load("collector_dev.csv"), test = load("collector_test.csv");
// today's asking prices for the flagged model years we saw, so the app can show them next to the flag
// keyed by model year, and by model year and trim (a Carrera and a GT3 differ more than any model-year range shows)
const trimKey = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const snaps = {};
for (const r of [...dev, ...test].filter((r) => r.flag)) {
  (snaps[`${r.flag.key}|${r.year}`] ||= []).push(r);
  if (trimKey(r.trim)) (snaps[`${r.flag.key}|${r.year}|${trimKey(r.trim)}`] ||= []).push(r);
}
const snapshots = Object.fromEntries(
  Object.entries(snaps)
    .filter(([, s]) => s.length >= 3)
    .map(([k, s]) => {
      const p = s.map((r) => r.price);
      return [k, { ads: s.length, low: Math.min(...p), high: Math.max(...p), trims: new Set(s.map((r) => trimKey(r.trim))).size, source: [...new Set(s.map((r) => r.source))].join(" + ") }];
    }),
);
const worstUnflagged = Object.entries(Object.groupBy(test.filter((r) => !r.frozen), (r) => r.page))
  .map(([page, s]) => ({ page, ads: s.length, bias_pct: r1(Math.exp(median(s.map((r) => r.d))) - 1) }))
  .sort((a, b) => Math.abs(b.bias_pct) - Math.abs(a.bias_pct))
  .slice(0, 3);

// would one shared factor do for the exotic makes? Leave one model out: correct each model by the mean lean
// of the others and see what's left. (It isn't fit or used anywhere; it's why the app flags instead.)
const exo = Object.entries(Object.groupBy(dev.filter((r) => r.flag?.kind === "make"), (r) => r.flag.key)).map(([key, s]) => ({ key, lean: median(s.map((r) => r.d)) }));
const exoticLomo = exo.map(({ key, lean }) => {
  const others = exo.filter((x) => x.key !== key).map((x) => x.lean);
  const f = -others.reduce((a, b) => a + b, 0) / others.length;
  return { model: key, bias_pct: r1(Math.exp(lean) - 1), lomo_pct: r1(Math.exp(lean + f) - 1) };
});
const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };

market.collector_check = {
  as_of: "2026-12-18",
  note: "Dealer asking prices. The rule (src/engine/collector.js) was written after the Cars.com sample and before the Autotrader sample; Cayman/Boxster were added after the Autotrader test.",
  dev: { source: "Cars.com", ...split(dev, "frozen"), exotic_sd: Math.round(sd(exo.map((x) => x.lean)) * 1000) / 1000, exotic_lomo: exoticLomo },
  test: { source: "Autotrader", rule: "as frozen before the test", ...split(test, "frozen"), worst_not_flagged: worstUnflagged },
  test_current_rule: split(test, "flag"),
  snapshots,
};
fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
console.log(JSON.stringify({ ...market.collector_check, snapshots: Object.keys(snapshots).length }, null, 1));
