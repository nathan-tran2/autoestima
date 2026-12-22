// All the fresh dealer-ad tests that didn't pick their models on purpose (Cars.com Dec 18, then Autotrader
// Dec 19, Dec 20, Dec 20 night, Dec 20 late night, Dec 20 early morning, the tenth, eleventh, twelfth and
// fourteenth tests' random draws on Dec 21, the fifteenth's, sixteenth's, twenty-fifth's and twenty-sixth's random draws of 2006-2014 cars,
// the seventeenth's of 2022-2024 cars, the twentieth's and twenty-first's of 2024-25 cars, the twenty-fourth's of
// 2022-23 cars, the twenty-fifth's and twenty-sixth's of 2006-2014 cars and the twenty-seventh's and
// twenty-eighth's of 2015-21 cars, and the twenty-ninth's of 2020-21 cars), for the home page's headline. The seventh, eighth and ninth picked their models,
// so they're out. Each test alone swings a lot
// with which 12-17 models it happened to pick (a typical miss of 11.8%, 17.8%, 9.1%, 16.1%, 15.8% and
// 11.4%), so the headline uses all of them. Each test's ads are priced as the site stood when that test
// ran (the estimates were the same through the first four; the make correction came before the fifth,
// and its refit before the sixth).
// The paste step is simulated as in the test scripts: each ad's estimate scaled by the median ratio of
// the next 3 ads on its page (pages with 4 or more ads).
//
//   node model/fresh_pooled.mjs            (prints)
//   node model/fresh_pooled.mjs --write    (stores it in public/data/market.json as fresh_pooled)
import fs from "node:fs";
import { decodeTrees, gunzip, joinParts } from "../src/engine/binary.js";
import { Estimator } from "../src/engine/estimator.js";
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
const idx = data("model.json"), ri = data("retention.json"), meta = data("meta.json"), market = data("market.json");
const { make_factors: _makeFactors, model_factors: _modelFactors, age_factor: _ageFactor, newer: _newer, recent_range: _recent, mileage_factor: _mileage, state_factors: _stateF, ...asTested } = market; // as this check ran: before the make correction (model/make_calibrate.mjs) and the age factor
// each test priced as the site stood when it ran: the first four before the make correction, the
// fifth with it (model/make_calibrate.mjs)
const main = { ...idx, trees: decodeTrees(await bin(idx.bin)) }, ret = { ...ri, trees: decodeTrees(await bin(ri.bin)) };
const engine = (m) => {
  const x = new Estimator(main, meta, ret, data("msrp.json"), m);
  x.factors = () => [{ baseline: 0 }]; // only values are needed
  x.whatIf = () => [];
  x.valueCurve = () => [];
  return x;
};
// the make factors the fifth test checked (refit afterwards; model/make_calibrate.mjs)
const checkedFactors = (m) => (m.fifth_check?.make_factors_version ? Object.fromEntries(Object.entries(m.fifth_check.make_factors_version).map(([k, f]) => [k, { factor: f }])) : m.make_factors);
const e = engine(asTested), site = engine({ ...asTested, make_factors: checkedFactors(market) });
// the sixth test checked the factors as refit on all five earlier tests
const sixthFactors = market.sixth_check?.make_factors_version ? Object.fromEntries(Object.entries(market.sixth_check.make_factors_version).map(([k, f]) => [k, { factor: f }])) : market.make_factors;
const refit = engine({ ...asTested, make_factors: sixthFactors });

// the tenth test (Dec 21) drew its models at random and ran with the make and model factors then deployed
const version = (v) => v && Object.fromEntries(Object.entries(v).map(([k, f]) => [k, { factor: f }]));
const tenth = market.tenth_check ? engine({ ...asTested, make_factors: version(market.tenth_check.make_factors_version), model_factors: version(market.tenth_check.model_factors_version) }) : null;
// the eleventh (Dec 21, early morning), another random draw, ran with the refit factors and the narrower range for corrected models
const eleventh = market.eleventh_check
  ? engine({ ...asTested, make_factors: version(market.eleventh_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.eleventh_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;

// the twelfth (Dec 21, night), a third random draw, ran with the weighted corrections, range sd 0.05 and the
// partial paste pull, so its pasted ads move n / (n + n0) of the way, as the site did then
const twelfth = market.twelfth_check
  ? engine({ ...asTested, make_factors: version(market.twelfth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twelfth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twelfthPull = market.twelfth_check ? 3 / (3 + market.twelfth_check.paste_version.n0) : 1;
// the fourteenth (Dec 21, morning), a fourth random draw, with the corrections refit on the twelfth's and
// thirteenth's ads and n0 = 5.2
const fourteenth = market.fourteenth_check
  ? engine({ ...asTested, make_factors: version(market.fourteenth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.fourteenth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const fourteenthPull = market.fourteenth_check ? 3 / (3 + market.fourteenth_check.paste_version.n0) : 1;
// the fifteenth (Dec 21, early morning), the first random draw of older cars (2008-2013), with the
// fourteenth's corrections, before the age factor its rule added
const fifteenth = market.fifteenth_check
  ? engine({ ...asTested, make_factors: version(market.fifteenth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.fifteenth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const fifteenthPull = market.fifteenth_check ? 3 / (3 + market.fifteenth_check.paste_version.n0) : 1;
// the sixteenth (Dec 21, morning), a second random draw of older cars (2006-2014), with the age factor of 1.13
// the fifteenth's rule added, before its own refit and range widening
const sixteenth = market.sixteenth_check
  ? engine({ ...asTested, age_factor: market.sixteenth_check.age_factor_version, make_factors: version(market.sixteenth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.sixteenth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const sixteenthPull = market.sixteenth_check ? 3 / (3 + market.sixteenth_check.paste_version.n0) : 1;
// the seventeenth (Dec 21, morning), the first random draw of cars newer than the listings (2022-2024)
const seventeenth = market.seventeenth_check
  ? engine({ ...asTested, age_factor: market.seventeenth_check.age_factor_version, make_factors: version(market.seventeenth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.seventeenth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const seventeenthPull = market.seventeenth_check ? 3 / (3 + market.seventeenth_check.paste_version.n0) : 1;
// the twentieth (Dec 21, morning), a random draw of 2024-25 cars, with the refit after the eighteenth test
// and the trim fix after the nineteenth (its rule 3 then widened their range, which doesn't move estimates)
const twentieth = market.twentieth_check
  ? engine({ ...asTested, age_factor: market.twentieth_check.age_factor_version, reborn: market.twentieth_check.reborn_version, make_factors: version(market.twentieth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentieth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentiethPull = market.twentieth_check ? 3 / (3 + market.twentieth_check.paste_version.n0) : 1;
// the twenty-first (Dec 21, late morning), a second random draw of 2024-25 cars, with the refit after the
// nineteenth test (its rule 3 then widened their range again, which doesn't move estimates)
const twentyfirst = market.twentyfirst_check
  ? engine({ ...asTested, age_factor: market.twentyfirst_check.age_factor_version, reborn: market.twentyfirst_check.reborn_version, new_factor: market.twentyfirst_check.new_factor_version, make_factors: version(market.twentyfirst_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentyfirst_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentyfirstPull = market.twentyfirst_check ? 3 / (3 + market.twentyfirst_check.paste_version.n0) : 1;
// the twenty-fourth (Dec 21, morning), a random draw of 2022-23 cars, with the newest-years corrections and the
// main corrections stopping at 2021
const twentyfourth = market.twentyfourth_check
  ? engine({ ...asTested, age_factor: market.twentyfourth_check.age_factor_version, reborn: market.twentyfourth_check.reborn_version, new_factor: market.twentyfourth_check.new_factor_version, newer: market.twentyfourth_check.newer_version, make_factors: version(market.twentyfourth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentyfourth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentyfourthPull = market.twentyfourth_check ? 3 / (3 + market.twentyfourth_check.paste_version.n0) : 1;
// the twenty-fifth (Dec 21, morning), a third random draw of older cars (2006-2014)
const twentyfifth = market.twentyfifth_check
  ? engine({ ...asTested, age_factor: market.twentyfifth_check.age_factor_version, reborn: market.twentyfifth_check.reborn_version, new_factor: market.twentyfifth_check.new_factor_version, newer: market.twentyfifth_check.newer_version, make_factors: version(market.twentyfifth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentyfifth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentyfifthPull = market.twentyfifth_check ? 3 / (3 + market.twentyfifth_check.paste_version.n0) : 1;
// the twenty-sixth (Dec 21, morning), a fourth random draw of older cars (2006-2014)
const twentysixth = market.twentysixth_check
  ? engine({ ...asTested, age_factor: market.twentysixth_check.age_factor_version, reborn: market.twentysixth_check.reborn_version, new_factor: market.twentysixth_check.new_factor_version, newer: market.twentysixth_check.newer_version, make_factors: version(market.twentysixth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentysixth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentysixthPull = market.twentysixth_check ? 3 / (3 + market.twentysixth_check.paste_version.n0) : 1;
// the twenty-seventh (Dec 21, late morning), a fifth random draw of 2015-2021 cars
const twentyseventh = market.twentyseventh_check
  ? engine({ ...asTested, age_factor: market.twentyseventh_check.age_factor_version, reborn: market.twentyseventh_check.reborn_version, new_factor: market.twentyseventh_check.new_factor_version, newer: market.twentyseventh_check.newer_version, make_factors: version(market.twentyseventh_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentyseventh_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentyseventhPull = market.twentyseventh_check ? 3 / (3 + market.twentyseventh_check.paste_version.n0) : 1;
// the twenty-eighth (Dec 21, late morning), a sixth random draw of 2015-2021 cars, after the refit with the twenty-seventh's ads
const twentyeighth = market.twentyeighth_check
  ? engine({ ...asTested, age_factor: market.twentyeighth_check.age_factor_version, reborn: market.twentyeighth_check.reborn_version, new_factor: market.twentyeighth_check.new_factor_version, newer: market.twentyeighth_check.newer_version, make_factors: version(market.twentyeighth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentyeighth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentyeighthPull = market.twentyeighth_check ? 3 / (3 + market.twentyeighth_check.paste_version.n0) : 1;
// the twenty-ninth (Dec 21, late morning), a random draw of 2020-21 cars
const twentyninth = market.twentyninth_check
  ? engine({ ...asTested, recent_range: market.twentyninth_check.recent_range_version, age_factor: market.twentyninth_check.age_factor_version, reborn: market.twentyninth_check.reborn_version, new_factor: market.twentyninth_check.new_factor_version, newer: market.twentyninth_check.newer_version, make_factors: version(market.twentyninth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.twentyninth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const twentyninthPull = market.twentyninth_check ? 3 / (3 + market.twentyninth_check.paste_version.n0) : 1;
// the thirtieth (Dec 21, midday), a second random draw of 2020-21 cars, with the twenty-ninth's wider range
const thirtieth = market.thirtieth_check
  ? engine({ ...asTested, recent_range: market.thirtieth_check.recent_range_version, age_factor: market.thirtieth_check.age_factor_version, reborn: market.thirtieth_check.reborn_version, new_factor: market.thirtieth_check.new_factor_version, newer: market.thirtieth_check.newer_version, make_factors: version(market.thirtieth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtieth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtiethPull = market.thirtieth_check ? 3 / (3 + market.thirtieth_check.paste_version.n0) : 1;
// the thirty-first (Dec 21, midday), older cars, a fifth draw, with the 0.20 older-car range
const thirtyfirst = market.thirtyfirst_check
  ? engine({ ...asTested, recent_range: market.thirtyfirst_check.recent_range_version, age_factor: market.thirtyfirst_check.age_factor_version, reborn: market.thirtyfirst_check.reborn_version, new_factor: market.thirtyfirst_check.new_factor_version, newer: market.thirtyfirst_check.newer_version, make_factors: version(market.thirtyfirst_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtyfirst_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtyfirstPull = market.thirtyfirst_check ? 3 / (3 + market.thirtyfirst_check.paste_version.n0) : 1;
// the thirty-second (Dec 21, afternoon), a third random draw of 2024-25 cars
const thirtysecond = market.thirtysecond_check
  ? engine({ ...asTested, recent_range: market.thirtysecond_check.recent_range_version, age_factor: market.thirtysecond_check.age_factor_version, reborn: market.thirtysecond_check.reborn_version, new_factor: market.thirtysecond_check.new_factor_version, newer: market.thirtysecond_check.newer_version, make_factors: version(market.thirtysecond_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtysecond_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtysecondPull = market.thirtysecond_check ? 3 / (3 + market.thirtysecond_check.paste_version.n0) : 1;
// the thirty-third (Dec 21, afternoon), a fourth random draw of 2024-25 cars
const thirtythird = market.thirtythird_check
  ? engine({ ...asTested, recent_range: market.thirtythird_check.recent_range_version, age_factor: market.thirtythird_check.age_factor_version, reborn: market.thirtythird_check.reborn_version, new_factor: market.thirtythird_check.new_factor_version, newer: market.thirtythird_check.newer_version, make_factors: version(market.thirtythird_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtythird_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtythirdPull = market.thirtythird_check ? 3 / (3 + market.thirtythird_check.paste_version.n0) : 1;
// the thirty-fourth (Dec 21, afternoon), a random draw across 2015-25 after the refit with the 28th-33rd tests' ads
const thirtyfourth = market.thirtyfourth_check
  ? engine({ ...asTested, recent_range: market.thirtyfourth_check.recent_range_version, age_factor: market.thirtyfourth_check.age_factor_version, reborn: market.thirtyfourth_check.reborn_version, new_factor: market.thirtyfourth_check.new_factor_version, newer: market.thirtyfourth_check.newer_version, make_factors: version(market.thirtyfourth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtyfourth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtyfourthPull = market.thirtyfourth_check ? 3 / (3 + market.thirtyfourth_check.paste_version.n0) : 1;
// the thirty-fifth (Dec 21, afternoon), older and 2015-18 cars, the first with the mileage factor
const thirtyfifth = market.thirtyfifth_check
  ? engine({ ...asTested, recent_range: market.thirtyfifth_check.recent_range_version, mileage_factor: market.thirtyfifth_check.mileage_factor_version, age_factor: market.thirtyfifth_check.age_factor_version, reborn: market.thirtyfifth_check.reborn_version, new_factor: market.thirtyfifth_check.new_factor_version, newer: market.thirtyfifth_check.newer_version, make_factors: version(market.thirtyfifth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtyfifth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtyfifthPull = market.thirtyfifth_check ? 3 / (3 + market.thirtyfifth_check.paste_version.n0) : 1;
// the thirty-sixth (Dec 21, evening), 2015-19 and 2020-21 cars after the refit with the 34th/35th ads and the rebalanced ranges
const thirtysixth = market.thirtysixth_check
  ? engine({ ...asTested, recent_range: market.thirtysixth_check.recent_range_version, mileage_factor: market.thirtysixth_check.mileage_factor_version, age_factor: market.thirtysixth_check.age_factor_version, reborn: market.thirtysixth_check.reborn_version, new_factor: market.thirtysixth_check.new_factor_version, newer: market.thirtysixth_check.newer_version, make_factors: version(market.thirtysixth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtysixth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtysixthPull = market.thirtysixth_check ? 3 / (3 + market.thirtysixth_check.paste_version.n0) : 1;
// the thirty-seventh (Dec 21, evening), a random draw across 2015-25, the first with the state factors
const thirtyseventh = market.thirtyseventh_check
  ? engine({ ...asTested, recent_range: market.thirtyseventh_check.recent_range_version, mileage_factor: market.thirtyseventh_check.mileage_factor_version, state_factors: market.thirtyseventh_check.state_factors_version, age_factor: market.thirtyseventh_check.age_factor_version, reborn: market.thirtyseventh_check.reborn_version, new_factor: market.thirtyseventh_check.new_factor_version, newer: market.thirtyseventh_check.newer_version, make_factors: version(market.thirtyseventh_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtyseventh_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtyseventhPull = market.thirtyseventh_check ? 3 / (3 + market.thirtyseventh_check.paste_version.n0) : 1;
// the thirty-eighth (Dec 21, night), a random draw across 2015-25 after the refit with the 36th/37th ads
const thirtyeighth = market.thirtyeighth_check
  ? engine({ ...asTested, recent_range: market.thirtyeighth_check.recent_range_version, mileage_factor: market.thirtyeighth_check.mileage_factor_version, state_factors: market.thirtyeighth_check.state_factors_version, age_factor: market.thirtyeighth_check.age_factor_version, reborn: market.thirtyeighth_check.reborn_version, new_factor: market.thirtyeighth_check.new_factor_version, newer: market.thirtyeighth_check.newer_version, make_factors: version(market.thirtyeighth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtyeighth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtyeighthPull = market.thirtyeighth_check ? 3 / (3 + market.thirtyeighth_check.paste_version.n0) : 1;
// the thirty-ninth (Dec 21, night), a random draw of older cars with everything on
const thirtyninth = market.thirtyninth_check
  ? engine({ ...asTested, recent_range: market.thirtyninth_check.recent_range_version, mileage_factor: market.thirtyninth_check.mileage_factor_version, state_factors: market.thirtyninth_check.state_factors_version, age_factor: market.thirtyninth_check.age_factor_version, reborn: market.thirtyninth_check.reborn_version, new_factor: market.thirtyninth_check.new_factor_version, newer: market.thirtyninth_check.newer_version, make_factors: version(market.thirtyninth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.thirtyninth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const thirtyninthPull = market.thirtyninth_check ? 3 / (3 + market.thirtyninth_check.paste_version.n0) : 1;
// the fortieth (Dec 21, night), a plain random draw across 2015-25 with nothing new in it
const fortieth = market.fortieth_check
  ? engine({ ...asTested, recent_range: market.fortieth_check.recent_range_version, mileage_factor: market.fortieth_check.mileage_factor_version, state_factors: market.fortieth_check.state_factors_version, age_factor: market.fortieth_check.age_factor_version, reborn: market.fortieth_check.reborn_version, new_factor: market.fortieth_check.new_factor_version, newer: market.fortieth_check.newer_version, make_factors: version(market.fortieth_check.make_factors_version), model_factors: Object.fromEntries(Object.entries(market.fortieth_check.model_factors_version).map(([k, v]) => [k, { ...v }])) })
  : null;
const fortiethPull = market.fortieth_check ? 3 / (3 + market.fortieth_check.paste_version.n0) : 1;

// Since Dec 21 (the twenty-seventh test) each ad counts once, in the first test that priced it, as each
// test's own script already did (6 ads a later test found again had been counted twice here), and a car the
// site flags as a collector by its full trim stays out, as the later tests' scripts set them aside: the
// seventeenth's two Hellcats, and the tenth's five Shelby GT350s, which its script, written before the
// collector rule, kept.
const pooledSeen = new Set();
const read = (f, test, pageOf, est = e, pull = 1) =>
  fs.readFileSync(here + f, "utf8").trim().split("\n").slice(1).map((l) => {
    const [make, model, year, trim, miles, price, state, city] = l.split(",");
    const key = [make, model, year, miles, price].join("|").toLowerCase();
    if (pooledSeen.has(key)) return null;
    pooledSeen.add(key);
    const drive = /awd|4wd|4motion|4x4|xdrive|quattro|sh-awd|z71|zr2/i.test(trim) ? "4wd" : "";
    const inputs = withTrim({ manufacturer: make, model, trim: trim.split(" ")[0], year: +year, odometer: +miles, state, title_status: "clean", drive }, meta);
    return { test, price: +price, inputs, page: pageOf({ make, model, year, city }), est, pull, trimCollector: !!collectorCheck(make, model, trim || "") };
  }).filter(Boolean);
const cars = [
  ...read("carscom_listings.csv", "Cars.com, Dec 18", (c) => `${c.year} ${c.make} ${c.model}`),
  ...read("fresh_listings.csv", "Autotrader, Dec 19", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...read("third_listings.csv", "Autotrader, Dec 20", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...read("fourth_listings.csv", "Autotrader, Dec 20 night", (c) => `${c.make} ${c.model} · ${c.city}`),
  ...(fs.existsSync(here + "fifth_listings.csv") ? read("fifth_listings.csv", "Autotrader, Dec 20 late night", (c) => `${c.make} ${c.model} · ${c.city}`, site) : []),
  ...(fs.existsSync(here + "sixth_listings.csv") ? read("sixth_listings.csv", "Autotrader, Dec 20 early morning", (c) => `${c.make} ${c.model} · ${c.city}`, refit) : []),
  ...(tenth ? read("tenth_listings.csv", "Autotrader, Dec 21 (random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, tenth) : []),
  ...(eleventh ? read("eleventh_listings.csv", "Autotrader, Dec 21 (second random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, eleventh) : []),
  ...(twelfth ? read("twelfth_listings.csv", "Autotrader, Dec 21 (third random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twelfth, twelfthPull) : []),
  ...(fourteenth ? read("fourteenth_listings.csv", "Autotrader, Dec 21 (fourth random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, fourteenth, fourteenthPull) : []),
  ...(fifteenth ? read("fifteenth_listings.csv", "Autotrader, Dec 21 (older cars, random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, fifteenth, fifteenthPull) : []),
  ...(sixteenth ? read("sixteenth_listings.csv", "Autotrader, Dec 21 (older cars, second random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, sixteenth, sixteenthPull) : []),
  ...(seventeenth ? read("seventeenth_listings.csv", "Autotrader, Dec 21 (2022-2024 cars, random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, seventeenth, seventeenthPull) : []),
  ...(twentieth ? read("twentieth_listings.csv", "Autotrader, Dec 21 (2024-25 cars, random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentieth, twentiethPull) : []),
  ...(twentyfirst ? read("twentyfirst_listings.csv", "Autotrader, Dec 21 (2024-25 cars, second random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentyfirst, twentyfirstPull) : []),
  ...(twentyfourth ? read("twentyfourth_listings.csv", "Autotrader, Dec 21 (2022-23 cars, random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentyfourth, twentyfourthPull) : []),
  ...(twentyfifth ? read("twentyfifth_listings.csv", "Autotrader, Dec 21 (older cars, third random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentyfifth, twentyfifthPull) : []),
  ...(twentysixth ? read("twentysixth_listings.csv", "Autotrader, Dec 21 (older cars, fourth random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentysixth, twentysixthPull) : []),
  ...(twentyseventh ? read("twentyseventh_listings.csv", "Autotrader, Dec 21 (2015-21 cars, fifth random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentyseventh, twentyseventhPull) : []),
  ...(twentyeighth ? read("twentyeighth_listings.csv", "Autotrader, Dec 21 (2015-21 cars, sixth random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentyeighth, twentyeighthPull) : []),
  ...(twentyninth ? read("twentyninth_listings.csv", "Autotrader, Dec 21 (2020-21 cars, random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, twentyninth, twentyninthPull) : []),
  ...(thirtieth ? read("thirtieth_listings.csv", "Autotrader, Dec 21 (2020-21 cars, second random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtieth, thirtiethPull) : []),
  ...(thirtyfirst ? read("thirtyfirst_listings.csv", "Autotrader, Dec 21 (older cars, fifth random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtyfirst, thirtyfirstPull) : []),
  ...(thirtysecond ? read("thirtysecond_listings.csv", "Autotrader, Dec 21 (2024-25 cars, third random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtysecond, thirtysecondPull) : []),
  ...(thirtythird ? read("thirtythird_listings.csv", "Autotrader, Dec 21 (2024-25 cars, fourth random draw)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtythird, thirtythirdPull) : []),
  ...(thirtyfourth ? read("thirtyfourth_listings.csv", "Autotrader, Dec 21 (2015-25 cars, random draw after the refit)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtyfourth, thirtyfourthPull) : []),
  ...(thirtyfifth ? read("thirtyfifth_listings.csv", "Autotrader, Dec 21 (2006-18 cars, with the mileage factor)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtyfifth, thirtyfifthPull) : []),
  ...(thirtysixth ? read("thirtysixth_listings.csv", "Autotrader, Dec 21 (2015-21 cars, after the refit and the range rebalance)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtysixth, thirtysixthPull) : []),
  ...(thirtyseventh ? read("thirtyseventh_listings.csv", "Autotrader, Dec 21 (2015-25 cars, with the state factors)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtyseventh, thirtyseventhPull) : []),
  ...(thirtyeighth ? read("thirtyeighth_listings.csv", "Autotrader, Dec 21 (2015-25 cars, after the refit with the 36th/37th ads)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtyeighth, thirtyeighthPull) : []),
  ...(thirtyninth ? read("thirtyninth_listings.csv", "Autotrader, Dec 21 (older cars, everything on)", (c) => `${c.make} ${c.model} · ${c.city}`, thirtyninth, thirtyninthPull) : []),
  ...(fortieth && fs.existsSync(here + "fortieth_listings.csv") ? read("fortieth_listings.csv", "Autotrader, Dec 21 (2015-25 cars, as the site stands)", (c) => `${c.make} ${c.model} · ${c.city}`, fortieth, fortiethPull) : []),
];
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => Math.round(x * 1000) / 10;
let current = null;
for (const c of cars) {
  const r = c.est.estimate(c.inputs, 0);
  Object.assign(c, { est: r.estimate, d: Math.log(r.estimate / c.price), collector: !!r.collector || c.trimCollector });
  // the range half-width the site shows for this car today (the paste range scales with it)
  if (process.argv.includes("--paste-band")) {
    const now = (current ||= engine(market)).estimate(c.inputs, 0);
    c.half = Math.log(now.high / now.low) / 2;
  }
}
const ok = cars.filter((c) => !c.collector);
const pasted = [];
for (const p of new Set(ok.map((c) => c.page))) {
  const pg = ok.filter((c) => c.page === p);
  if (pg.length < 4) continue;
  pg.forEach((c, i) => {
    const ratios = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((r) => r > 0.4 && r < 2.5);
    if (ratios.length < 3) return;
    pasted.push({ test: c.test, before: Math.abs(c.d), after: Math.abs(Math.log((c.est * median(ratios) ** c.pull) / c.price)) });
  });
}
if (process.argv.includes("--paste-band")) {
  // The paste step's range (market.paste.q10 / q90), from the three random-draw tests of Dec 21, each priced
  // as the site stood when it ran, so none of these estimates had seen these ads: each ad pulled
  // n / (n + n0) of the way toward the next 3 ads on its page (n = 3, n0 = market.paste.n0), and the 10th
  // and 90th percentiles of what's left (the fixed range, set after the twelfth test, whose pasted range
  // had held 75%), and k for the scaled range below.
  //   node model/fresh_pooled.mjs --paste-band [--by-width] [--write] [--scaled]
  const n0 = market.paste.n0, w = 3 / (3 + n0);
  const d = [];
  let dh;
  const only = (c) => /Dec 21 \((random draw|second random draw|third random draw)\)/.test(c.test);
  for (const p of new Set(ok.filter(only).map((c) => c.page))) {
    const pg = ok.filter((c) => c.page === p);
    if (pg.length < 4) continue;
    pg.forEach((c, i) => {
      const ratios = [1, 2, 3].map((k) => pg[(i + k) % pg.length]).map((o) => o.price / o.est).filter((r) => r > 0.4 && r < 2.5);
      if (ratios.length === 3) d.push(Math.log(c.price / (c.est * median(ratios) ** w))), (dh ||= []).push(c.half);
    });
  }
  // Since Dec 21 (after the thirteenth test) the site scales the pasted range to each car's own range:
  // k times the half-width of the likely range it shows for that car today, k set so 80% of these ads land
  // inside. A fixed range held 84% for cars with narrow ranges and 75% for wide ones; scaled, 79-80% each.
  const relLeft = d.map((x, i) => Math.abs(x) / dh[i]).sort((x, y) => x - y);
  const kScaled = Math.round(relLeft[Math.floor(0.8 * (relLeft.length - 1))] * 1000) / 1000;
  if (process.argv.includes("--by-width")) {
    const idx = dh.map((h, i) => i).sort((a, b) => dh[a] - dh[b]), n = idx.length;
    for (const [a, b] of [[0, n / 3], [n / 3, (2 * n) / 3], [(2 * n) / 3, n]]) {
      const part = idx.slice(Math.floor(a), Math.floor(b));
      const ins = part.filter((i) => d[i] >= market.paste.q10 && d[i] <= market.paste.q90).length / part.length;
      const ratio = part.map((i) => Math.abs(d[i]) / dh[i]).sort((x, y) => x - y);
      console.log("half-width", r1(dh[part[0]]), "-", r1(dh[part[part.length - 1]]), "ads", part.length, "inside the fixed range", r1(ins), "median |left| / half-width", Math.round(ratio[ratio.length >> 1] * 1000) / 1000);
    }
    // a range scaled to each car's own: k times its 2021 half-width, k set so 80% land inside
    const rel = d.map((x, i) => Math.abs(x) / dh[i]).sort((x, y) => x - y);
    const k = rel[Math.floor(0.8 * (rel.length - 1))];
    console.log("k for 80% of all", Math.round(k * 1000) / 1000);
    for (const [a, b] of [[0, n / 3], [n / 3, (2 * n) / 3], [(2 * n) / 3, n]]) {
      const part = idx.slice(Math.floor(a), Math.floor(b));
      console.log("  scaled range inside, by width tercile:", r1(part.filter((i) => Math.abs(d[i]) <= k * dh[i]).length / part.length));
    }
  }
  d.sort((a, b) => a - b);
  const q = (p) => d[Math.floor(p * (d.length - 1))];
  const inside = (lo, hi) => r1(d.filter((x) => x >= lo && x <= hi).length / d.length);
  const band = { n0, pull: Math.round(w * 1000) / 1000, ads: d.length, q10: Math.round(q(0.1) * 1000) / 1000, q90: Math.round(q(0.9) * 1000) / 1000, k: kScaled, in_band_before: inside(market.paste.q10, market.paste.q90) };
  console.log(JSON.stringify(band));
  if (process.argv.includes("--write")) {
    // k is stored only with --scaled: the fourteenth test's planned rule took the scaled range back out
    // (82.6% inside against 78.1% for the fixed one, with 80% the target)
    const { k: _k, ...rest } = market.paste;
    market.paste = { ...rest, q10: band.q10, q90: band.q90, ...(process.argv.includes("--scaled") ? { k: band.k } : {}), band_from: { tests: "the tenth, eleventh and twelfth (Dec 21 random draws)", ...band, band_before: market.paste.band_from?.band_before ?? [market.paste.q10, market.paste.q90] } };
    fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
    console.log("stored as market.paste");
  }
  process.exit(0);
}
if (process.argv.includes("--paste-band-n")) {
  // The pasted range by how many ads were pasted (plan and rule: model/paste_range_n_check.md). Every unpicked
  // test's ads, each priced as the site stood when its test ran; each ad pulled n / (n + n0) of the way toward
  // the median ratio of the next n ads on its page: 3 (pages with 4+ ads) for the 3-5 range, 6 (pages with 7+)
  // for the 6-or-more range. Each range is the 10th-90th percentile of what's left, checked leaving each test
  // out of its own range.
  //   node model/fresh_pooled.mjs --paste-band-n [--write]
  const n0 = market.paste.n0, rq = (x) => Math.round(x * 1000) / 1000;
  const left = (n) => {
    const out = [];
    for (const p of new Set(ok.map((c) => c.page))) {
      const pg = ok.filter((c) => c.page === p);
      if (pg.length < n + 1) continue;
      pg.forEach((c, i) => {
        const ratios = Array.from({ length: n }, (_, k) => pg[(i + k + 1) % pg.length]).map((o) => o.price / o.est).filter((r) => r > 0.4 && r < 2.5);
        if (ratios.length < Math.min(n, 3)) return;
        const m = ratios.length;
        out.push({ test: c.test, d: Math.log(c.price / (c.est * median(ratios) ** (m / (m + n0)))) });
      });
    }
    return out;
  };
  const qs = (ds) => {
    const s = [...ds].sort((a, b) => a - b);
    return [s[Math.floor(0.1 * (s.length - 1))], s[Math.floor(0.9 * (s.length - 1))]];
  };
  const pct = (rs, inside) => r1(rs.filter(inside).length / rs.length);
  const fixed = [market.paste.q10, market.paste.q90];
  const res = {};
  for (const [name, n, from] of [["3-5", 3, 3], ["6+", 6, 6]]) {
    const rs = left(n);
    const [q10, q90] = qs(rs.map((r) => r.d));
    // leave one test out
    const byTest = {};
    for (const t of new Set(rs.map((r) => r.test))) byTest[t] = qs(rs.filter((r) => r.test !== t).map((r) => r.d));
    res[name] = {
      from, pasted: n, ads: rs.length, q10: rq(q10), q90: rq(q90),
      inside_leave_one_test_out: pct(rs, (r) => r.d >= byTest[r.test][0] && r.d <= byTest[r.test][1]),
      inside_fixed: pct(rs, (r) => r.d >= fixed[0] && r.d <= fixed[1]),
      narrower_than_fixed: r1(1 - (q90 - q10) / (fixed[1] - fixed[0])),
    };
  }
  const rule = {
    each_77_83: Object.values(res).every((b) => b.inside_leave_one_test_out >= 77 && b.inside_leave_one_test_out <= 83),
    fixed_off_somewhere: Object.values(res).some((b) => b.inside_fixed < 77 || b.inside_fixed > 83),
    six_plus_10pct_narrower: res["6+"].narrower_than_fixed >= 10,
  };
  const out = { n0, fixed, ranges: res, rule, adopt: Object.values(rule).every(Boolean) };
  console.log(JSON.stringify(out, null, 1));
  if (process.argv.includes("--write")) {
    if (!out.adopt) throw new Error("the rule didn't pass: nothing written");
    market.paste = { ...market.paste, by_n: Object.values(res).map((b) => ({ from: b.from, q10: b.q10, q90: b.q90 })), by_n_check: { viewed: "Dec 22, 2026", source: "model/fresh_pooled.mjs --paste-band-n; plan in model/paste_range_n_check.md", rule, ranges: res } };
    fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
    console.log("stored as market.paste.by_n");
  }
  process.exit(0);
}
const summary = (rows, ps) => ({ ads: rows.length, median_miss: r1(median(rows.map((c) => Math.abs(c.d)))), pasted: { ads: ps.length, before: r1(median(ps.map((p) => p.before))), after: r1(median(ps.map((p) => p.after))) } });
const out = {
  ...summary(ok, pasted),
  tests: Object.fromEntries([...new Set(ok.map((c) => c.test))].map((t) => [t, summary(ok.filter((c) => c.test === t), pasted.filter((p) => p.test === t))])),
  // by model year, for the Value page's note on how close we've been for cars that age (each ad priced as
  // the site stood when its test ran)
  by_age: [[null, 2014], [2015, 2021], [2022, null]]
    .map(([lo, hi]) => {
      const rs = ok.filter((c) => (lo == null || c.inputs.year >= lo) && (hi == null || c.inputs.year <= hi));
      if (!rs.length) return null;
      const ys = rs.map((c) => c.inputs.year);
      return { from: Math.min(...ys), to: Math.max(...ys), ads: rs.length, median_miss: r1(median(rs.map((c) => Math.abs(c.d)))) };
    })
    .filter(Boolean),
};
// The goal set on Dec 21 (written into the fortieth test's plan before its ads were collected): a typical miss
// of 9% or less on fresh 2015-25 dealer ads, judged on the thirty-seventh, thirty-eighth and fortieth tests'
// ads, each priced as the site stood for it, with a 90% interval from 2000 resamples of whole search pages.
// Met if the typical miss is 9.0% or less; clearly met only if the whole interval is.
const GOAL = ["Autotrader, Dec 21 (2015-25 cars, with the state factors)", "Autotrader, Dec 21 (2015-25 cars, after the refit with the 36th/37th ads)", "Autotrader, Dec 21 (2015-25 cars, as the site stands)"];
const goalRows = ok.filter((c) => GOAL.includes(c.test));
if (goalRows.some((c) => c.test === GOAL[2])) {
  const pages = [...new Set(goalRows.map((c) => c.test + "|" + c.page))].map((p) => goalRows.filter((c) => c.test + "|" + c.page === p));
  let seed = 46;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const stat = (rs) => median(rs.map((c) => Math.abs(c.d)));
  const bs = [];
  for (let b = 0; b < 2000; b++) bs.push(stat(Array.from({ length: pages.length }, () => pages[Math.floor(rand() * pages.length)]).flat()));
  bs.sort((x, y) => x - y);
  const q = (p) => bs[Math.floor(p * (bs.length - 1))];
  const miss = r1(stat(goalRows)), iv = [r1(q(0.05)), r1(q(0.95))];
  out.goal = { tests: ["thirty-seventh", "thirty-eighth", "fortieth"], ads: goalRows.length, pages: pages.length, median_miss: miss, interval_90: iv, target: 9, met: miss <= 9, clearly_met: iv[1] <= 9 };
}
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--write")) {
  market.fresh_pooled = out;
  fs.writeFileSync(dir + "market.json", JSON.stringify(market, null, 1) + "\n");
  // and the app's slim copy (model/build_market_live.mjs), which this script, run last after a test, keeps current
  const { marketLive } = await import("./build_market_live.mjs");
  fs.writeFileSync(dir + "market_live.json", JSON.stringify(marketLive(market)));
  console.log("stored as market.fresh_pooled");
}
