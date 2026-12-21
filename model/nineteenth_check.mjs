// Nineteenth fresh test, written down before any of its ads were collected (Dec 21, 2026, morning).
//
// Why: after the eighteenth test, models the 2021 listings don't know (a Ford Maverick, a Hyundai Palisade)
// got corrections keyed by the name typed in, and reborn nameplates (the 2021+ Trailblazer) by name and the
// year they came back: Maverick -34%, Palisade +39%, K5 +17%, Santa Cruz +18%, Trailblazer (2021 on) -24%
// and more. Those were fit on the eighteenth test's own ads (and, for the 2019+ Blazer and Passport, earlier
// tests'), so they're untested. This test checks them on other model years and other places.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads.
// - The draw (run `node model/nineteenth_check.mjs --draw`; deterministic, seed 20261229): every family with
//   such a correction, each with one two-year window, 2020-21, 2021-22 or 2024-25, among the years it was
//   sold and sharing no model year with the eighteenth test's window for it; 26 metros from METROS (none
//   used by any earlier search), two per family.
// - Collection and screens exactly as the twelfth: Autotrader, used (not certified), within 100 miles, the
//   heading must be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped,
//   collector cars set aside.
// - Scored with the site as deployed, against the site as the eighteenth test priced these cars (its stored
//   version, before the refit: no keys for unknown or reborn models).
// - Rule 1: on ads that get one of these corrections, they stay unless the 90% interval of their gain in
//   typical miss (miss without minus miss with) lies wholly below zero. Then they come out.
// - Range coverage and the paste step are reported, not ruled on.
// - Picked on purpose (the models with these corrections), so it doesn't join the pooled headline.
//
//   node model/nineteenth_check.mjs --draw     (prints the draw)
//   node model/nineteenth_check.mjs            (prints the scores)
//   node model/nineteenth_check.mjs --write    (also stores them in public/data/market.json as nineteenth_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";
import { earlierFiles } from "./test_order.mjs";

// families with a correction of this kind: [correction key, first model year sold, the eighteenth test's window]
const FAMILIES = {
  "ford|maverick": ["ford|maverick", 2022, 2022], "hyundai|palisade": ["hyundai|palisade", 2020, 2022], "kia|k5": ["kia|k5", 2021, 2023],
  "hyundai|santa cruz": ["hyundai|santa cruz", 2022, 2023], "kia|seltos": ["kia|seltos", 2021, 2023], "tesla|model y": ["tesla|model y", 2020, 2023],
  "mazda|cx-30": ["mazda|cx30", 2020, 2022], "mazda|cx-50": ["mazda|cx50", 2023, 2022], "chevrolet|trailblazer": ["chevrolet|trailblazer@2021", 2021, 2022],
  "ford|bronco": ["ford|bronco@2021", 2021, 2023], "ford|mustang mach-e": ["ford|mustang mache@2021", 2021, 2022],
  "chevrolet|blazer": ["chevrolet|blazer@2019", 2019, null], "honda|passport": ["honda|passport@2019", 2019, null],
};
// none used by any earlier search
const METROS = [
  ["Temple", "tx", "76501"], ["Palestine", "tx", "75801"], ["Plainview", "tx", "79072"], ["Hobbs", "nm", "88240"], ["Montrose", "co", "81401"],
  ["Laramie", "wy", "82070"], ["Havre", "mt", "59501"], ["Dickinson", "nd", "58601"], ["Brookings", "sd", "57006"], ["McCook", "ne", "69001"],
  ["Great Bend", "ks", "67530"], ["Durant", "ok", "74701"], ["El Dorado", "ar", "71730"], ["Natchitoches", "la", "71457"], ["Vicksburg", "ms", "39180"],
  ["Albertville", "al", "35950"], ["Statesboro", "ga", "30458"], ["Okeechobee", "fl", "34972"], ["Laurinburg", "nc", "28352"], ["Martinsville", "va", "24112"],
  ["Lewistown", "pa", "17044"], ["Malone", "ny", "12953"], ["Rumford", "me", "04276"], ["Greenfield", "ma", "01301"], ["Ashtabula", "oh", "44004"],
  ["Jasper", "in", "47546"], ["Mount Pleasant", "mi", "48858"], ["Fergus Falls", "mn", "56537"],
];
function draw() {
  let s = 20261229 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const picks = [];
  for (const [k, [, first, w18]] of Object.entries(FAMILIES)) {
    const years = [2020, 2021, 2024].filter((y) => y + 1 >= first && (w18 == null || y > w18 + 1 || y + 1 < w18));
    picks.push({ key: k, year: years[Math.floor(rand() * years.length)] });
  }
  const metros = [...METROS], chosen = [];
  while (chosen.length < 2 * picks.length) chosen.push(metros.splice(Math.floor(rand() * metros.length), 1)[0]);
  return picks.map((p, i) => ({ ...p, metros: [chosen[2 * i], chosen[2 * i + 1]] }));
}
if (process.argv.includes("--draw")) {
  for (const d of draw()) console.log(`${d.key.padEnd(30)} ${d.year}-${d.year + 1}   ${d.metros.map((m) => `${m[0]} ${m[1].toUpperCase()} ${m[2]}`).join(";  ")}`);
  process.exit(0);
}

const here = new URL(".", import.meta.url).pathname;
const dir = new URL("../public/data/", import.meta.url).pathname;
const data = (f) => JSON.parse(fs.readFileSync(dir + f));
const part = (f) => {
  const b = fs.readFileSync(dir + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const bin = (files) => gunzip(joinParts([].concat(files).map(part)));
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json"), msrp = data("msrp.json");
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const fast = (e) => {
  e.factors = () => [{ baseline: 0 }];
  e.whatIf = () => [];
  e.valueCurve = () => [];
  return e;
};
// what was deployed when this test ran (stored with its result, so it reproduces after later refits)
const stored = market.nineteenth_check;
const version = stored?.market_version ?? Object.fromEntries(["model_factors", "make_factors", "age_factor", "reborn", "paste", "factor_sd"].map((k) => [k, market[k]]));
const SPECIAL = new Set(Object.values(FAMILIES).map(([k]) => k));
// as deployed then: no newest-years range (the twentieth test added it)
const site = fast(new Estimator(main, meta, ret, msrp, { ...market, recent_range: null, mileage_factor: null, state_factors: null, new_factor: null, newer: null, ...version }));
// the site as the eighteenth test priced these cars: before the refit, with no keys for unknown or reborn models
const before = { ...market.eighteenth_check.market_version, reborn: {} };
const without = fast(new Estimator(main, meta, ret, msrp, { ...market, recent_range: null, mileage_factor: null, state_factors: null, new_factor: null, newer: null, ...before }));

const earlier = new Set();
for (const f of earlierFiles("nineteenth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "nineteenth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const all = fs.existsSync(here + "nineteenth_listings.csv")
  ? fs.readFileSync(here + "nineteenth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      // as deployed when this test ran, the trim merge dropped the name as typed, so a trim ("Trailblazer LT")
      // kept these corrections from applying; fixed after this test (src/engine/features.js withTrim)
      const deployed = { ...inputs };
      delete deployed.baseModel;
      return { make, model, trim, year: +year, price: +price, city, inputs, deployed, family: `${make}|${model}`, page: `${make} ${model} · ${city}`, repeat: earlier.has([make, model, year, miles, price].join("|").toLowerCase()) };
    })
  : [];
const fresh = all.filter((c) => !c.repeat);
if (!fresh.length) {
  console.log("no ads yet: collect model/nineteenth_listings.csv first (see the plan above)");
  process.exit(0);
}
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
for (const c of fresh) {
  const r = site.estimate(c.deployed, 0), w = without.estimate(c.deployed, 0), f = site.estimate(c.inputs, 0);
  Object.assign(c, {
    df: Math.log(f.estimate / c.price),
    inFixed: c.price >= f.low && c.price <= f.high,
    keyFixed: f.market?.model?.factor ? site.correctionKey(site.row(c.inputs)) : null,
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    dw: Math.log(w.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    inWithout: c.price >= w.low && c.price <= w.high,
    key: r.market?.model?.factor ? site.correctionKey(site.row(c.deployed)) : null,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
  c.special = SPECIAL.has(c.key);
  c.specialFixed = SPECIAL.has(c.keyFixed);
}
const everyday = fresh.filter((c) => !c.collector);
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 29;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows, k = "d") => (rows.length ? r1(median(rows.map((c) => Math.abs(c[k])))) : null);
const score = (rows) =>
  rows.length
    ? {
        cars: rows.length,
        pages: pagesOf(rows).length,
        bias: r1(median(rows.map((c) => c.d))),
        bias_without: r1(median(rows.map((c) => c.dw))),
        median_miss: missOf(rows),
        median_miss_without: missOf(rows, "dw"),
        in_range: r1(rows.filter((c) => c.inRange).length / rows.length),
        in_range_without: r1(rows.filter((c) => c.inWithout).length / rows.length),
        bias_fixed: r1(median(rows.map((c) => c.df))),
        median_miss_fixed: missOf(rows, "df"),
        in_range_fixed: r1(rows.filter((c) => c.inFixed).length / rows.length),
      }
    : null;
const gain = (rows) => (rows.length ? Math.round((missOf(rows, "dw") - missOf(rows)) * 10) / 10 : null);
const special = everyday.filter((c) => c.special);
const rule1 = special.length ? { ...score(special), interval_90_gain: boot(special, gain), interval_90_miss: boot(special, (rs) => missOf(rs)) } : { cars: 0 };
rule1.corrections_stay = !(rule1.cars && rule1.interval_90_gain[1] < 0);
// reported, not ruled on: the same corrections once they apply with a trim too (the fix above), on every ad
// that gets one, against the eighteenth test's version
const gainFixed = (rows) => (rows.length ? Math.round((missOf(rows, "dw") - missOf(rows, "df")) * 10) / 10 : null);
const specialFixed = everyday.filter((c) => c.specialFixed);
const fixedRule = specialFixed.length ? { ...score(specialFixed), interval_90_gain: boot(specialFixed, gainFixed), interval_90_miss: boot(specialFixed, (rs) => missOf(rs, "df")) } : { cars: 0 };
// the paste step as deployed, reported
const pull3 = 3 / (3 + version.paste.n0);
for (const p of pagesOf(everyday)) {
  if (p.length < 4) continue;
  p.forEach((c, i) => {
    const qs = [1, 2, 3].map((k) => p[(i + k) % p.length]).map((o) => o.price / o.est).filter((q) => q > 0.4 && q < 2.5);
    if (qs.length < 3) return;
    c.pasted = Math.log((c.est * median(qs) ** pull3) / c.price);
  });
}
const pastedRows = everyday.filter((c) => c.pasted != null);
for (const p of pagesOf(everyday)) {
  const s = score(p);
  console.log(p[0].page.padEnd(42), String(p.length).padStart(3), String(p[0].keyFixed).padEnd(28), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " without", String(s.median_miss_without).padStart(5), " fixed", String(s.median_miss_fixed).padStart(5), "lean", String(s.bias_fixed).padStart(6), " in", s.in_range, s.in_range_fixed);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 26 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  market_version: version,
  before_version: "the eighteenth test's market_version, with no reborn keys",
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => c.family)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: score(everyday),
  rule_corrections: rule1,
  with_trim_fix: fixedRule,
  pasted: pastedRows.length ? { cars: pastedRows.length, median_miss: r1(median(pastedRows.map((c) => Math.abs(c.pasted)))), median_miss_before: missOf(pastedRows) } : { cars: 0 },
  by_model: Object.fromEntries([...new Set(everyday.map((c) => c.family))].map((m) => {
    const rs = everyday.filter((c) => c.family === m);
    return [m, { ...score(rs), key: rs.find((c) => c.keyFixed)?.keyFixed ?? null }];
  })),
};
console.log(JSON.stringify({ ...out, market_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.nineteenth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.nineteenth_check");
}
