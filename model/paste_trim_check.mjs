// Pasted ads of your own trim (Dec 22, 2026). Plan and rule: model/paste_trim_check.md, written before this ran.
//
// Simulates the Value page's paste step on the fresh tests' search pages, with and without leaving out pasted
// ads of other trims when at least 2 share the valued car's trim, and scores both.
//
//   node model/paste_trim_check.mjs
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator, trimWord } from "../src/engine/estimator.js";
import { withTrim } from "../src/engine/features.js";
import { collectorCheck } from "../src/engine/collector.js";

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
const e = new Estimator(main, meta, ret, msrp, market);
e.factors = () => [{ baseline: 0 }];
e.whatIf = () => [];
e.valueCurve = () => [];
const N0 = market.paste.n0;

const TESTS = ["carscom", "fresh", "third", "fourth", "fifth", "sixth", "tenth", "eleventh", "twelfth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "twentieth", "twentyfirst", "twentyfourth", "twentyfifth", "twentysixth", "twentyseventh", "twentyeighth", "twentyninth", "thirtieth", "thirtyfirst", "thirtysecond", "thirtythird", "thirtyfourth", "thirtyfifth", "thirtysixth", "thirtyseventh", "thirtyeighth", "thirtyninth", "fortieth"];
const ads = [], seen = new Set();
for (const t of TESTS) {
  for (const l of fs.readFileSync(here + t + "_listings.csv", "utf8").trim().split("\n").slice(1)) {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const seenKey = [make, model, year, miles, price].join("|").toLowerCase();
    if (seen.has(seenKey)) continue;
    seen.add(seenKey);
    if (collectorCheck(make, model, trim || "")) continue;
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = { ...withTrim({ manufacturer: make, model, trim: trim || "", year: +year, odometer: +miles, state, title_status: "clean", drive }, meta), baseModel: model };
    const r = e.estimate(inputs, 0);
    if (r.collector || !(r.estimate > 0)) continue;
    ads.push({ test: t, page: `${t}|${make}|${model}|${city}`, word: trimWord(trim), year: +year, price: +price, est: r.estimate });
  }
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
const usable = (o) => o.price / o.est > 0.4 && o.price / o.est < 2.5;
// the value after pasting `pasted` for car c; null if fewer than 2 usable ads
const paste = (c, pasted) => {
  const u = pasted.filter(usable);
  if (u.length < 2) return null;
  const ratio = median(u.map((o) => o.price / o.est));
  return c.est * ratio ** (u.length / (u.length + N0));
};
const sameTrim = (c, pasted) => {
  const s = pasted.filter((o) => usable(o) && o.word === c.word);
  return s.length >= 2 ? s : pasted;
};

const byPage = new Map();
for (const a of ads) (byPage.get(a.page) || byPage.set(a.page, []).get(a.page)).push(a);
const results = { next3: [], page: [] };
for (const pg of byPage.values()) {
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    if (!c.word) return;
    const ways = { next3: [1, 2, 3].map((k) => pg[(i + k) % pg.length]), page: pg.filter((_, j) => j !== i) };
    for (const [way, pasted] of Object.entries(ways)) {
      const before = paste(c, pasted);
      if (before == null) continue;
      const picked = sameTrim(c, pasted);
      const after = paste(c, picked) ?? before;
      results[way].push({ year: c.year, changed: picked !== pasted, before: Math.abs(Math.log(before / c.price)), after: Math.abs(Math.log(after / c.price)), none: Math.abs(Math.log(c.est / c.price)) });
    }
  });
}
const score = (rs) => ({ ads: rs.length, no_paste: r1(median(rs.map((r) => r.none))), before: r1(median(rs.map((r) => r.before))), after: r1(median(rs.map((r) => r.after))) });
const bandOf = (y) => (y <= 2014 ? "2006-14" : y <= 2021 ? "2015-21" : "2022-25");
const out = {};
for (const [way, rs] of Object.entries(results)) {
  out[way] = {
    all: score(rs),
    changed: score(rs.filter((r) => r.changed)),
    bands: Object.fromEntries(["2006-14", "2015-21", "2022-25"].map((b) => [b, score(rs.filter((r) => bandOf(r.year) === b))])),
  };
}
const fell = (s, d) => Math.round((s.before - s.after) * 10) / 10 >= d;
out.rule = {
  changed_falls_05: fell(out.next3.changed, 0.5) && fell(out.page.changed, 0.5),
  all_not_up: out.next3.all.after <= out.next3.all.before && out.page.all.after <= out.page.all.before,
  no_band_worse_01: ["next3", "page"].every((w) => Object.values(out[w].bands).every((b) => Math.round((b.after - b.before) * 10) / 10 <= 0.1)),
};
out.adopt = Object.values(out.rule).every(Boolean);
console.log(JSON.stringify(out, null, 1));
