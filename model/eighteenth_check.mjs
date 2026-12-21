// Eighteenth fresh test, written down before any of its ads were collected (Dec 21, 2026, morning).
//
// Why: every earlier draw came from the models most listed in 2021, so nameplates launched or reborn since
// 2019 were never drawn: Ford Maverick and Bronco, Kia Telluride and K5, Hyundai Palisade, Tesla Model Y and
// more. The model learned from 2021 Craigslist listings, and it handles them three ways:
// - it doesn't know the model at all (a Maverick, a Palisade, a Model Y, a K5): it prices the car as
//   "other" for its make, from that make's other listings;
// - it knows the name from an older, different car (the 2021+ Trailblazer is a small crossover; the 2002-09
//   Trailblazer in the listings was a truck-based SUV), or files it under a related name (a Mustang Mach-E
//   under the Mustang);
// - it knows it from a few early listings (a Telluride from 14).
// A quick look while planning (no ads) found 2022 figures that look far off for some of them, so this
// test measures each group on today's dealer ads, with rules fixed first for the first two.
//
// Plan, fixed before collecting:
// - Code and data frozen at the commit that adds this file. Nothing is fit or tuned on these ads.
// - The draw (run `node model/eighteenth_check.mjs --draw`; deterministic, seed 20261228): 15 families from
//   NEWPLATES, equally likely, each with one two-year window, 2022-23 or 2023-24, among the years it was
//   sold; and 30 metros from METROS (none used by any earlier search), two per family.
// - Collection and screens exactly as the twelfth: Autotrader, used (not certified), within 100 miles, the
//   heading must be exactly year + model, up to 12 ads a page, ads seen in an earlier test dropped,
//   collector cars set aside.
// - Each ad is put in a group by how the site as deployed handles it: "unknown" if it prices the car as
//   model "other" or from its new price alone, "reborn" if its family is in REBORN, else "known".
// - Rule 1, unknown models: if the typical miss on "unknown" ads is at least 20% and the lower end of its
//   90% interval is at least 15%, the Value page flags any car whose model it doesn't know: a warning that
//   the figure is a guess from the make's other listings, no deal label, and a pointer to today's ads.
// - Rule 2, reborn nameplates: the same test on "reborn" ads; if it holds, the families in REBORN get the
//   same flag from their rebirth model year on.
// - "known" ads are reported, not ruled on.
// - Not a random draw of what people value (it picks nameplates on purpose), so it doesn't join the pooled
//   headline.
//
//   node model/eighteenth_check.mjs --draw     (prints the draw)
//   node model/eighteenth_check.mjs            (prints the scores)
//   node model/eighteenth_check.mjs --write    (also stores them in public/data/market.json as eighteenth_check)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";
import { earlierFiles } from "./test_order.mjs";

// family: [first model year sold, last model year sold (2024 if still sold)]
const NEWPLATES = {
  "ford|maverick": [2022, 2024], "ford|bronco": [2021, 2024], "ford|bronco sport": [2021, 2024], "ford|mustang mach-e": [2021, 2024],
  "chevrolet|trailblazer": [2021, 2024], "chevrolet|blazer": [2019, 2024], "kia|k5": [2021, 2024], "kia|telluride": [2020, 2024],
  "kia|seltos": [2021, 2024], "kia|carnival": [2022, 2024], "hyundai|palisade": [2020, 2024], "hyundai|venue": [2020, 2024],
  "hyundai|santa cruz": [2022, 2024], "jeep|gladiator": [2020, 2024], "tesla|model y": [2020, 2024], "toyota|corolla cross": [2022, 2024],
  "toyota|venza": [2021, 2024], "subaru|ascent": [2019, 2024], "mazda|cx-30": [2020, 2024], "mazda|cx-50": [2023, 2024],
  "nissan|kicks": [2018, 2024], "volkswagen|atlas": [2018, 2024], "volkswagen|atlas cross sport": [2020, 2024], "honda|passport": [2019, 2024],
};
// nameplates the 2021 listings know from an older, different car (or file under a related name), and the
// model year the new one started
const REBORN = { "chevrolet|trailblazer": 2021, "chevrolet|blazer": 2019, "ford|bronco": 2021, "ford|mustang mach-e": 2021, "toyota|venza": 2021, "honda|passport": 2019 };
// none used by any earlier search
const METROS = [
  ["Ottawa", "il", "61350"], ["Freeport", "il", "61032"], ["Cambridge", "oh", "43725"], ["Defiance", "oh", "43512"], ["Bedford", "in", "47421"],
  ["Adrian", "mi", "49221"], ["Escanaba", "mi", "49829"], ["Rhinelander", "wi", "54501"], ["Sheboygan", "wi", "53081"], ["Sunbury", "pa", "17801"],
  ["Olean", "ny", "14760"], ["Cortland", "ny", "13045"], ["Easton", "md", "21601"], ["Brattleboro", "vt", "05301"], ["Statesville", "nc", "28677"],
  ["London", "ky", "40741"], ["Clarksburg", "wv", "26301"], ["Rome", "ga", "30161"], ["Marianna", "fl", "32446"], ["Selma", "al", "36701"],
  ["Pittsburg", "ks", "66762"], ["Marshalltown", "ia", "50158"], ["Gillette", "wy", "82716"], ["Alamogordo", "nm", "88310"], ["Lodi", "ca", "95240"],
  ["Moses Lake", "wa", "98837"], ["Rexburg", "id", "83440"], ["Bullhead City", "az", "86442"], ["Kerrville", "tx", "78028"], ["Corsicana", "tx", "75110"],
  ["Stephenville", "tx", "76401"], ["Carlsbad", "nm", "88220"],
];
function draw() {
  let s = 20261228 >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = Object.entries(NEWPLATES).map(([k, [first, last]]) => ({ k, first, last }));
  const picks = [];
  while (picks.length < 15) {
    const [p] = left.splice(Math.floor(rand() * left.length), 1);
    const years = [2022, 2023].filter((y) => y + 1 >= p.first && y <= p.last);
    picks.push({ key: p.k, year: years[Math.floor(rand() * years.length)] });
  }
  const metros = [...METROS], chosen = [];
  while (chosen.length < 30) chosen.push(metros.splice(Math.floor(rand() * metros.length), 1)[0]);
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
// what was deployed when this test ran (stored with its result, so it reproduces after later changes)
const stored = market.eighteenth_check;
const version = stored?.market_version ?? Object.fromEntries(["model_factors", "make_factors", "age_factor", "paste", "factor_sd"].map((k) => [k, market[k]]));
// as deployed then: no newest-years range (the twentieth test added it)
const site = fast(new Estimator(main, meta, ret, msrp, { ...market, recent_range: null, mileage_factor: null, state_factors: null, new_factor: null, newer: null, ...version }));

const earlier = new Set();
for (const f of earlierFiles("eighteenth_listings.csv", fs.readdirSync(here).filter((f) => /_listings\.csv$/.test(f) && f !== "eighteenth_listings.csv"))) {
  const [hdr, ...ls] = fs.readFileSync(here + f, "utf8").trim().split("\n");
  const h = hdr.split(",");
  const at = (c, k) => c[h.indexOf(k)];
  if (!["make", "model", "year", "miles", "price"].every((k) => h.includes(k))) continue;
  for (const l of ls) {
    const c = l.split(",");
    earlier.add([at(c, "make"), at(c, "model"), at(c, "year"), at(c, "miles"), at(c, "price")].join("|").toLowerCase());
  }
}
const all = fs.existsSync(here + "eighteenth_listings.csv")
  ? fs.readFileSync(here + "eighteenth_listings.csv", "utf8").trim().split("\n").slice(1).map((l) => {
      const [make, model, year, trim, miles, price, state, city] = l.split(",");
      const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
      const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
      return { make, model, trim, year: +year, price: +price, city, inputs, family: `${make}|${model}`, page: `${make} ${model} · ${city}`, repeat: earlier.has([make, model, year, miles, price].join("|").toLowerCase()) };
    })
  : [];
const fresh = all.filter((c) => !c.repeat);
if (!fresh.length) {
  console.log("no ads yet: collect model/eighteenth_listings.csv first (see the plan above)");
  process.exit(0);
}
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
for (const c of fresh) {
  const r = site.estimate(c.inputs, 0);
  Object.assign(c, {
    est: r.estimate,
    d: Math.log(r.estimate / c.price),
    inRange: c.price >= r.low && c.price <= r.high,
    as: r.row.model,
    mode: r.mode,
    collector: !!r.collector || !!collectorCheck(c.make, c.model, c.trim || ""),
  });
  c.group = r.row.model === "other" || r.mode === "retention" ? "unknown" : REBORN[c.family] && c.year >= REBORN[c.family] ? "reborn" : "known";
}
const everyday = fresh.filter((c) => !c.collector);
const pagesOf = (rows) => [...new Set(rows.map((c) => c.page))].map((p) => rows.filter((c) => c.page === p));
function boot(rows, stat) {
  const pages = pagesOf(rows);
  let seed = 28;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = [];
  for (let b = 0; b < 2000; b++) out.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  const s = out.filter((x) => x != null).sort((x, y) => x - y), q = (p) => s[Math.floor(p * (s.length - 1))];
  return [q(0.05), q(0.95)];
}
const missOf = (rows) => (rows.length ? r1(median(rows.map((c) => Math.abs(c.d)))) : null);
const score = (rows) =>
  rows.length
    ? { cars: rows.length, pages: pagesOf(rows).length, bias: r1(median(rows.map((c) => c.d))), median_miss: missOf(rows), in_range: r1(rows.filter((c) => c.inRange).length / rows.length), interval_90_miss: boot(rows, missOf) }
    : null;
const rule = (rows) => {
  const s = score(rows);
  return s ? { ...s, flag: s.median_miss >= 20 && s.interval_90_miss[0] >= 15 } : { cars: 0, flag: false };
};
for (const p of pagesOf(everyday)) {
  const s = score(p);
  console.log(p[0].page.padEnd(42), String(p.length).padStart(3), p[0].group.padEnd(8), `as ${p[0].as}`.padEnd(22), " lean", String(s.bias).padStart(6), " miss", String(s.median_miss).padStart(5), " in", s.in_range);
}
const out = {
  source: "Dealer ads on Autotrader within 100 miles of 30 metros (none used in earlier checks), viewed Dec 21, 2026",
  draw: draw().map((d) => ({ model: d.key, years: [d.year, d.year + 1], metros: d.metros.map((m) => `${m[0]}, ${m[1].toUpperCase()}`) })),
  market_version: version,
  pages: pagesOf(everyday).length,
  models: new Set(everyday.map((c) => c.family)).size,
  repeats_dropped: all.length - fresh.length,
  collector_set_aside: fresh.length - everyday.length,
  result: score(everyday),
  rule_unknown: rule(everyday.filter((c) => c.group === "unknown")),
  rule_reborn: rule(everyday.filter((c) => c.group === "reborn")),
  known: score(everyday.filter((c) => c.group === "known")),
  by_model: Object.fromEntries([...new Set(everyday.map((c) => c.family))].map((m) => {
    const rs = everyday.filter((c) => c.family === m);
    return [m, { ...score(rs), group: rs[0].group, priced_as: rs[0].as, mode: rs[0].mode }];
  })),
};
console.log(JSON.stringify({ ...out, market_version: "(stored)" }, null, 1));
if (process.argv.includes("--write")) {
  market.eighteenth_check = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  console.log("stored as market.eighteenth_check");
}
