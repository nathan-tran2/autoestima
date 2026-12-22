import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DealTag, Display, Kicker } from "../components/ui";
import { getMeta, load, makeName, modelName, money, numberWord } from "../lib/api";

const PRETTY = {
  manufacturer: "Make", model: "Model", condition: "Condition", fuel: "Fuel", title_status: "Title status",
  transmission: "Transmission", drive: "Drive", type: "Body type", paint_color: "Color", state: "State",
  age: "Age", odometer: "Mileage", miles_per_year: "Miles per year", cylinders: "Cylinders",
  log_msrp: "Price when new", msrp_gap: "New-price year gap",
};
const pct = (v) => `${Math.round(v)}%`;

// Results from our CSC 422 report and from retraining for this site. Same test rows within each block.
const COMPARE = [
  {
    split: "App test set · 20,957 cars (81/9/10 split)",
    rows: [
      ["CatBoost (Autoestima v1)", 0.806, 6015, 3095, "15.1%"],
      ["LightGBM, Huber loss (v2)", 0.837, 5514, 2644, "12.7%"],
      ["LightGBM + price when new (v3)", 0.842, 5422, 2599, "12.2%"],
      ["v3 + model families, retuned (v3.1)", 0.842, 5428, 2550, "11.8%"],
      ["v3.1 without relistings of test cars in training (v3.2)", 0.831, 5619, 2702, "12.5%"],
      ["v3.2 without payment-style prices in training (this site, v3.3)", 0.819, 5814, 2709, "12.3%", true],
    ],
  },
  {
    split: "App test cars that passed the price screen · 20,301 cars (656 suspected invalid prices left out, most likely payments or deposits)",
    rows: [["v3.3 (this site)", 0.875, 4816, 2402, "11.8%", true]],
  },
  {
    split: "Report's CatBoost split · ~43,000 cars (68/12/20)",
    rows: [
      ["Always guess the median price", -0.075, 14692, 9552, "—"],
      ["Linear regression (log price)", 0.69, 7892, 3893, "—"],
      ["CatBoost (report)", 0.805, 6264, 3020, "—"],
      ["LightGBM, Huber loss (v2)", 0.82, 6024, 2791, "13.2%"],
      ["LightGBM + price when new (v3)", 0.824, 5958, 2717, "12.5%"],
      ["v3.1", 0.822, 5988, 2667, "12.3%", true],
    ],
  },
  {
    split: "Report's XGBoost split · 31,436 cars (70/15/15)",
    rows: [
      ["XGBoost (report)", 0.845, 5411, 2844, "—"],
      ["LightGBM, Huber loss (v2)", 0.833, 5611, 2672, "12.7%"],
      ["LightGBM + price when new (v3)", 0.834, 5589, 2616, "12.3%"],
      ["v3.1", 0.836, 5564, 2565, "11.9%", true],
    ],
  },
];

const signedPct = (f) => `${f >= 1 ? "+" : "−"}${Math.abs(Math.round((f - 1) * 100))}%`;

export default function About() {
  const [meta, setMeta] = useState(null);
  const [market, setMarket] = useState(null);
  useEffect(() => {
    getMeta().then(setMeta).catch(() => {});
    load("market").then(setMarket).catch(() => {});
  }, []);
  const imp = meta ? Object.entries(meta.feature_importance) : [];
  const sp = meta?.special_metrics;
  const un = meta?.unseen_makes_test;
  const maxImp = imp.length ? imp[0][1] : 1;

  return (
    <div className="page">
      <Kicker>CSC 422 · Team 16 · NC State</Kicker>
      <Display>How it works</Display>
      <p className="lede">
        Autoestima is the app side of our machine learning class project on used car prices. <i>Autoestima</i> is Spanish for "self-esteem"; here it's <i>auto</i> (car) +{" "}
        <i>estima</i> (estimate). Everything runs in your browser: there's no server, and your car details and photos stay on your device. Two exceptions, both to NHTSA's free public services: a VIN you paste is sent to its decoder, and the year, make and model of a valued car are sent to its recall lookup.
      </p>
      {market?.fresh_pooled && (() => {
        const fp = market.fresh_pooled;
        // the latest unpicked tests, run on the site as it now stands; add each new test here
        const RECENT = ["thirtyfifth_check", "thirtysixth_check", "thirtyseventh_check", "thirtyeighth_check", "thirtyninth_check", "fortieth_check"].map((k) => market[k]?.result?.in_range).filter((x) => x != null);
        const col = market.collector_check?.test?.flagged;
        const old = (fp.by_age || []).find((a) => a.to < 2015);
        const range = RECENT.length ? `${Math.round(Math.min(...RECENT))}–${Math.round(Math.max(...RECENT))}%` : null;
        return (
          <div className="panel">
            <Kicker>In short</Kicker>
            <p>
              On {fp.ads.toLocaleString()} dealer ads from {numberWord(Object.keys(fp.tests || {}).length)} tests we ran after freezing the model, an estimate typically
              lands within <b>{fp.median_miss.toFixed(1)}%</b> of the asking price, or {fp.pasted.after.toFixed(1)}% once you paste 3 of today's ads for the same model.
            </p>
            <div className="table-wrap brief-ages">
              <table className="table">
                <thead>
                  <tr>
                    <th>Model years</th>
                    <th>Ads</th>
                    <th>Typical miss</th>
                  </tr>
                </thead>
                <tbody>
                  {[...(fp.by_age || [])].reverse().map((a) => (
                    <tr key={a.from}>
                      <td>
                        {a.from}–{a.to}
                      </td>
                      <td>{a.ads.toLocaleString()}</td>
                      <td>{a.median_miss.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="brief-list">
              {fp.goal && (
                <li>
                  <b>As the site stands now: {fp.goal.median_miss.toFixed(1)}%.</b> On the {numberWord(fp.goal.tests.length)} latest random draws of 2015–25 cars ({fp.goal.ads.toLocaleString()} ads), the typical miss was {fp.goal.median_miss.toFixed(1)}% ({fp.goal.interval_90[0]}–{fp.goal.interval_90[1]}%), against the 9% goal we set before the last of them.
                </li>
              )}
              {range && (
                <li>
                  <b>The range holds up.</b> It's built to hold 80% of asking prices; on the {numberWord(RECENT.length)} latest tests it held {range}.
                </li>
              )}
              <li>
                <b>Best on everyday cars from 2015 on.</b>
                {old ? ` Cars from before 2015 miss more (about ${Math.round(old.median_miss)}%),` : ""} and a few models still sit well off: the tests below name them.
              </li>
              <li>
                <b>Collector and exotic cars get a warning, not a number.</b>
                {col ? ` Our data would put them about ${Math.round(col.mape_med)}% off.` : ""}
              </li>
              <li>
                <b>It's a dealer's asking price, not a sale price.</b> Private sales and trade-ins usually come in lower; the value page shows both.
              </li>
            </ul>
            <p className="muted small">Everything below is the detail: every test, how it was planned before any ad was collected, and what changed after it.</p>
          </div>
        );
      })()}
      {meta && market && (() => {
        const all = meta.metrics.find((r) => r.set === "test"); // the screened test set, which the range check below uses too
        const kept = meta.metrics.find((r) => r.set === "test_all");
        const est = (meta.calibration || []).filter((c) => c.group === "Estimate");
        const cov = est.length ? est.reduce((a, c) => a + c.coverage * c.rows, 0) / est.reduce((a, c) => a + c.rows, 0) : null;
        const lc = market.listing_check?.with_factors, cc = market.carscom_check?.with_factors, col = market.collector_check?.test?.flagged, colN = market.collector_check?.test?.not_flagged;
        const fc = market.fresh_check?.result, tc = market.third_check?.result, qc = market.fourth_check?.result, vc = market.fifth_check?.result, fp = market.fresh_pooled;
        const nTests = numberWord(Object.keys(fp?.tests || {}).length);
        const tot = col && colN ? col.ads + colN.ads : null;
        const rows = [
          all && ["Held-out 2021 Craigslist listings", `Test split, suspected invalid prices screened out${kept ? ` (${Math.round(kept.mape_med * 10) / 10}% with them kept)` : ""}`, all.rows, all.mape_med, cov != null ? cov * 100 : null],
          lc && ["Edmunds dealer ads, 4 metros, Oct–Dec 2026", "Looked at many times while building, and the range widening came from Edmunds data: not a clean test", lc.cars, lc.median_miss, lc.in_range],
          cc && ["Cars.com dealer ads, 9 cities, Dec 2026", "Fresh: model frozen first", cc.cars, cc.median_miss, market.carscom_check.in_range_before_widening ?? cc.in_range],
          fc && ["Autotrader dealer ads, 28 metros, Dec 19 2026", `Fresh, planned before any ad was collected: ${market.fresh_check.models} models no earlier check used, range as the site showed it that day`, fc.cars, fc.median_miss, fc.in_range],
          tc && ["Autotrader dealer ads, 22 metros, Dec 20 2026", `Fresh, planned first: ${market.third_check.models} more unused models, the range as widened on Dec 19 night`, tc.cars, tc.median_miss, tc.in_range],
          qc && ["Autotrader dealer ads, 30 metros, Dec 20 2026 (night)", `Fresh, planned first: ${market.fourth_check.models} more unused models, the range as refit on all three earlier tests`, qc.cars, qc.median_miss, qc.in_range],
          vc && ["Autotrader dealer ads, 30 metros, Dec 20 2026 (late night)", `Fresh, planned first: ${market.fifth_check.models} more unused models, with the make correction (${vc.median_miss_without}% miss and ${Math.round(vc.in_range_without)}% inside without it)`, vc.cars, vc.median_miss, vc.in_range],
          market.sixth_check && ["Autotrader dealer ads, 30 metros, Dec 20 2026 (early morning)", `Fresh, planned first: ${market.sixth_check.models} more unused models, make factors refit (${market.sixth_check.result.median_miss_previous}% with the earlier ones, ${market.sixth_check.result.median_miss_without}% with none)`, market.sixth_check.result.cars, market.sixth_check.result.median_miss, market.sixth_check.result.in_range],
          market.seventh_check && ["Autotrader dealer ads, 30 metros, Dec 20 2026 (morning)", `Fresh, planned first: ${market.seventh_check.models} models picked from those with a model correction (${market.seventh_check.result.median_miss_previous}% without it); not in the pooled row`, market.seventh_check.result.cars, market.seventh_check.result.median_miss, market.seventh_check.result.in_range],
          market.eighth_check && ["Autotrader dealer ads, 30 metros, Dec 20 2026 (evening)", `Fresh, planned first: ${market.eighth_check.models} of the most common models with no model correction (heavy-duty pickups ${market.eighth_check.by_group.heavy_duty_trucks.median_miss}%, the rest ${market.eighth_check.by_group.everything_else.median_miss}%); not in the pooled row`, market.eighth_check.result.cars, market.eighth_check.result.median_miss, market.eighth_check.result.in_range],
          market.ninth_check && ["Autotrader dealer ads, 30 metros, Dec 20 2026 (before midnight)", `Fresh, planned first: ${market.ninth_check.models} models picked from those the eighth refit corrected or widened (${market.ninth_check.result.median_miss_previous}% before that refit); not in the pooled row`, market.ninth_check.result.cars, market.ninth_check.result.median_miss, market.ninth_check.result.in_range],
          market.tenth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (random draw)", `Fresh, planned first: 15 models drawn at random by how common they are (${market.tenth_check.models} had ads), the site as deployed (${market.tenth_check.result.median_miss_neither}% with no make or model corrections)`, market.tenth_check.result.cars, market.tenth_check.result.median_miss, market.tenth_check.result.in_range],
          market.eleventh_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (second random draw)", `Fresh, planned first: 15 more models drawn at random (${market.eleventh_check.models} had ads), with the refit corrections and the narrower range for corrected models (${market.eleventh_check.result.in_range_wide}% inside with the old range)`, market.eleventh_check.result.cars, market.eleventh_check.result.median_miss, market.eleventh_check.result.in_range],
          market.twelfth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (third random draw)", `Fresh, planned first: 15 more models drawn at random, with the corrections weighted by their ads, the range sd for corrected models at 5% and the gentler paste step (${market.twelfth_check.result.median_miss_previous}% with the corrections before)`, market.twelfth_check.result.cars, market.twelfth_check.result.median_miss, market.twelfth_check.result.in_range],
          market.thirteenth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (models with no correction)", `Fresh, planned first: 15 models drawn at random from those with no correction of their own, ${market.thirteenth_check.models} with ads; not in the pooled row (${market.thirteenth_check.result.median_miss_no_make}% without the make corrections)`, market.thirteenth_check.result.cars, market.thirteenth_check.result.median_miss, market.thirteenth_check.result.in_range],
          market.fourteenth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (fourth random draw)", `Fresh, planned first: 15 more common models drawn at random, with the corrections refit on the twelfth and thirteenth tests' ads (${market.fourteenth_check.result.median_miss_previous}% with the corrections before)`, market.fourteenth_check.result.cars, market.fourteenth_check.result.median_miss, market.fourteenth_check.result.in_range],
          market.fifteenth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (older cars)", `Fresh, planned first: 15 models drawn at random in 2008–13 model years, ${market.fifteenth_check.models} with ads; the first test of cars older than 2015, before the age factor its rule added (${market.fifteenth_check.result.median_miss_no_model}% without the model corrections)`, market.fifteenth_check.result.cars, market.fifteenth_check.result.median_miss, market.fifteenth_check.result.in_range],
          market.sixteenth_check && ["Autotrader dealer ads, 40 metros, Dec 21 2026 (older cars, second draw)", `Fresh, planned first: 20 models drawn at random in 2006–14 model years, ${market.sixteenth_check.models} with ads, with the age factor of ${market.sixteenth_check.age_factor_version?.factor} (${market.sixteenth_check.result.median_miss_without_age}% without it)`, market.sixteenth_check.result.cars, market.sixteenth_check.result.median_miss, market.sixteenth_check.result.in_range],
          market.seventeenth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (2022–24 cars)", `Fresh, planned first: 15 models drawn at random in 2022–24 model years, newer than any listing the model learned from (${market.seventeenth_check.result.median_miss_no_model}% without the model corrections)`, market.seventeenth_check.result.cars, market.seventeenth_check.result.median_miss, market.seventeenth_check.result.in_range],
          market.eighteenth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (new and reborn nameplates)", `Fresh, planned first: 15 nameplates launched or reborn since 2019, picked on purpose, so not in the pooled row (${market.eighteenth_check.rule_unknown.median_miss}% on the models our 2021 listings don't have; before the corrections that followed)`, market.eighteenth_check.result.cars, market.eighteenth_check.result.median_miss, market.eighteenth_check.result.in_range],
          market.nineteenth_check && ["Autotrader dealer ads, 26 metros, Dec 21 2026 (the new corrections, other years)", `Fresh, planned first: the 13 models with the new name-keyed corrections, in model years they weren't fit on; picked on purpose, so not pooled. Scored as deployed, when a bug kept most corrections from applying (${market.nineteenth_check.with_trim_fix.median_miss_fixed}% once fixed)`, market.nineteenth_check.result.cars, market.nineteenth_check.result.median_miss, market.nineteenth_check.result.in_range],
          market.twentieth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (2024–25 cars)", `Fresh, planned first: 15 models drawn at random in 2024–25 model years, the newest yet; before the wider range its rule added (${market.twentieth_check.rule_range.grid?.at(-1)?.in_range}% inside with it)`, market.twentieth_check.result.cars, market.twentieth_check.result.median_miss, market.twentieth_check.result.in_range],
          market.twentyfirst_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (2024–25 cars, second draw)", `Fresh, planned first: 15 more models drawn at random in 2024–25, with the twentieth's wider range (${market.twentyfirst_check.rule_range.extra_sd != null ? `${market.twentyfirst_check.rule_range.in_range_this_test}% inside with the range its rule refit` : ""})`, market.twentyfirst_check.result.cars, market.twentyfirst_check.result.median_miss, market.twentyfirst_check.result.in_range],
          market.twentysecond_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (newest-years corrections)", `Fresh, planned first: 15 of the 40 models with a newest-years correction, 2022–25; picked on purpose, so not pooled (${market.twentysecond_check.result.median_miss_before}% with the corrections before them)`, market.twentysecond_check.result.cars, market.twentysecond_check.result.median_miss, market.twentysecond_check.result.in_range],
          market.twentythird_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (models with no newest-years correction)", `Fresh, planned first: 15 of the 48 common models with none, 2022–25; picked by status, so not pooled. Scored as it stood; ${market.twentythird_check.rule_main_corrections_newest_years.median_miss_without}% without the main corrections, which its rule then stopped at 2021`, market.twentythird_check.result.cars, market.twentythird_check.result.median_miss, market.twentythird_check.result.in_range],
          market.twentyfourth_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (2022–23 cars)", `Fresh, planned first: 15 models drawn at random in 2022–23, with the newest-years corrections and the main ones stopping at 2021 (${market.twentyfourth_check.result.median_miss_without}% with no model corrections)`, market.twentyfourth_check.result.cars, market.twentyfourth_check.result.median_miss, market.twentyfourth_check.result.in_range],
          market.twentyfifth_check && ["Autotrader dealer ads, 50 metros, Dec 21 2026 (older cars, third draw)", `Fresh, planned first: 25 models drawn at random in 2006–14 model years, ${market.twentyfifth_check.models} with ads, with the age factor of ${market.twentyfifth_check.age_factor_version?.factor} and the range before its rule narrowed it (${market.twentyfifth_check.result.median_miss_without_age}% without the factor)`, market.twentyfifth_check.result.cars, market.twentyfifth_check.result.median_miss, market.twentyfifth_check.result.in_range],
          market.twentysixth_check && ["Autotrader dealer ads, 50 metros, Dec 21 2026 (older cars, fourth draw)", `Fresh, planned first: 25 more models drawn at random in 2006–14 model years, ${market.twentysixth_check.models} with ads, with the twenty-fifth's narrowed range (${market.twentysixth_check.range_this_test.in_range_at_018}% inside with the earlier one; ${market.twentysixth_check.result.median_miss_without_age}% without the age factor)`, market.twentysixth_check.result.cars, market.twentysixth_check.result.median_miss, market.twentysixth_check.result.in_range],
          market.twentyseventh_check && ["Autotrader dealer ads, 40 metros, Dec 21 2026 (2015–21 cars, fifth draw)", `Fresh, planned first: 20 models drawn at random in 2015–21 model years, ${market.twentyseventh_check.models} with ads; the first 2015–21 random draw since the fourteenth (${market.twentyseventh_check.result.median_miss_no_model}% without the model corrections)`, market.twentyseventh_check.result.cars, market.twentyseventh_check.result.median_miss, market.twentyseventh_check.result.in_range],
          market.twentyeighth_check && ["Autotrader dealer ads, 40 metros, Dec 21 2026 (2015–21 cars, sixth draw)", `Fresh, planned first: 20 more models drawn at random in 2015–21, ${market.twentyeighth_check.models} with ads, after the refit with the twenty-seventh's ads (${market.twentyeighth_check.result.median_miss_before}% with the corrections before it, ${market.twentyeighth_check.result.median_miss_no_model}% with none)`, market.twentyeighth_check.result.cars, market.twentyeighth_check.result.median_miss, market.twentyeighth_check.result.in_range],
          market.twentyninth_check && ["Autotrader dealer ads, 40 metros, Dec 21 2026 (2020–21 cars)", `Fresh, planned first: 20 models drawn at random in 2020–21, ${market.twentyninth_check.models} with ads; before the wider range its rule gave those years (${market.twentyninth_check.rule_recent_range.this_test_in_range ?? "—"}% inside with it; ${market.twentyninth_check.result.median_miss_no_model}% with no model corrections)`, market.twentyninth_check.result.cars, market.twentyninth_check.result.median_miss, market.twentyninth_check.result.in_range],
          market.thirtieth_check && ["Autotrader dealer ads, 40 metros, Dec 21 2026 (2020–21 cars)", `Fresh, planned first: a second random draw of 20 models in 2020–21, ${market.thirtieth_check.models} with ads; with the twenty-ninth's wider range for those years (${market.thirtieth_check.result.median_miss_no_model}% with no model corrections)`, market.thirtieth_check.result.cars, market.thirtieth_check.result.median_miss, market.thirtieth_check.result.in_range],
          market.thirtyfirst_check && ["Autotrader dealer ads, 50 metros, Dec 21 2026 (2006–14 cars)", `Fresh, planned first: a fifth random draw of 25 older models, ${market.thirtyfirst_check.models} with ads; with the age factor and the 0.20 older-car range set on the four earlier older-car tests (${market.thirtyfirst_check.result.median_miss_without_age}% without the age factor)`, market.thirtyfirst_check.result.cars, market.thirtyfirst_check.result.median_miss, market.thirtyfirst_check.result.in_range],
          market.thirtysecond_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (2024–25 cars)", `Fresh, planned first: a third random draw of 15 models in 2024–25, ${market.thirtysecond_check.models} with ads; with the range as it stood, which its rule then narrowed (${market.thirtysecond_check.result.median_miss_without}% without the newest-years corrections)`, market.thirtysecond_check.result.cars, market.thirtysecond_check.result.median_miss, market.thirtysecond_check.result.in_range],
          market.thirtythird_check && ["Autotrader dealer ads, 30 metros, Dec 21 2026 (2024–25 cars)", `Fresh, planned first: a fourth random draw of 15 models in 2024–25, ${market.thirtythird_check.models} with ads; with the range the thirty-second narrowed (${market.thirtythird_check.result.median_miss_without}% without the newest-years corrections)`, market.thirtythird_check.result.cars, market.thirtythird_check.result.median_miss, market.thirtythird_check.result.in_range],
          market.thirtyfourth_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2015–25 cars)", `Fresh, planned first: 24 models drawn at random, 12 in 2015–21 and 12 in 2022–23, after the refit with the twenty-eighth to thirty-third tests' ads (${market.thirtyfourth_check.result.median_miss_before}% with the corrections before it)`, market.thirtyfourth_check.result.cars, market.thirtyfourth_check.result.median_miss, market.thirtyfourth_check.result.in_range],
          market.thirtyfifth_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2006–18 cars)", `Fresh, planned first: 12 older models and 12 from 2015–18 drawn at random, ${market.thirtyfifth_check.models} with ads; the first test with the high-mileage factor (${market.thirtyfifth_check.result.median_miss_without_mileage}% without it)`, market.thirtyfifth_check.result.cars, market.thirtyfifth_check.result.median_miss, market.thirtyfifth_check.result.in_range],
          market.thirtysixth_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2015–21 cars)", `Fresh, planned first: 12 models drawn at random in 2015–19 and 12 in 2020–21, after the refit with the thirty-fourth's and thirty-fifth's ads and the rebalanced ranges (${market.thirtysixth_check.result.median_miss_before}% and ${market.thirtysixth_check.result.in_range_before}% inside with the corrections and ranges before)`, market.thirtysixth_check.result.cars, market.thirtysixth_check.result.median_miss, market.thirtysixth_check.result.in_range],
          market.thirtyseventh_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2015–23 cars)", `Fresh, planned first: 12 models drawn at random in 2015–21 and 12 in 2022–23, in towns drawn at random from a zip code table; the first test with the state factors (${market.thirtyseventh_check.result.median_miss_without_state}% without them)`, market.thirtyseventh_check.result.cars, market.thirtyseventh_check.result.median_miss, market.thirtyseventh_check.result.in_range],
          market.thirtyeighth_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2015–25 cars)", `Fresh, planned first: 12 models drawn at random in 2015–21 and 12 in 2022–25, after the refit with the thirty-sixth's and thirty-seventh's ads (${market.thirtyeighth_check.result.median_miss_before}% with the corrections before it)`, market.thirtyeighth_check.result.cars, market.thirtyeighth_check.result.median_miss, market.thirtyeighth_check.result.in_range],
          market.thirtyninth_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2006–14 cars)", `Fresh, planned first: a sixth random draw of 24 older models, ${market.thirtyninth_check.models} with ads, with everything on (${market.thirtyninth_check.result.median_miss_without_mileage}% without the mileage factor)`, market.thirtyninth_check.result.cars, market.thirtyninth_check.result.median_miss, market.thirtyninth_check.result.in_range],
          market.fortieth_check && ["Autotrader dealer ads, 48 metros, Dec 21 2026 (2015–25 cars)", `Fresh, planned first: 12 models drawn at random in 2015–19 and 12 in 2022–25, with nothing new on the site (${market.fortieth_check.result.median_miss_no_model}% without the model corrections)`, market.fortieth_check.result.cars, market.fortieth_check.result.median_miss, market.fortieth_check.result.in_range],
          fp && [`All ${nTests} unpicked fresh dealer-ad tests together`, `Cars.com Dec 18, then Autotrader, each priced as the site stood; ${fp.pasted.after.toFixed(1)}% after pasting 3 of today's ads`, fp.ads, fp.median_miss, null],
          col && ["Autotrader sports, collector and exotic cars: flagged", `${col.ads} of ${tot} ads; the app shows a warning and drops deal labels and projections`, col.ads, col.mape_med, col.in_range],
          colN && ["Same Autotrader sample: not flagged", `${colN.ads} of ${tot} ads`, colN.ads, colN.mape_med, colN.in_range],
        ].filter(Boolean);
        return (
          <details className="panel fold">
            <summary>
              <span className="kicker">Results at a glance</span>
              <span className="fold-hint">Every test, one row each ({rows.length} rows)</span>
            </summary>
            <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tested on</th>
                  <th>Cars</th>
                  <th>Typical miss</th>
                  <th>Observed coverage of the nominal 80% range</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([h, sub, n, miss, inr]) => (
                  <tr key={h}>
                    <td>
                      {h}
                      <div className="muted small">{sub}</div>
                    </td>
                    <td>{Number(n).toLocaleString()}</td>
                    <td>{(Math.round(miss * 10) / 10).toFixed(1)}%</td>
                    <td>{inr == null ? "—" : `${Math.round(inr)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <p className="muted small">
              Typical miss is the median of |estimate − asking price| / asking price. The Edmunds range figure includes the widening for today's market, which was built
              from Edmunds data, so it isn't a clean test. The Cars.com figure is from before that widening{market.carscom_check?.with_factors?.in_range ? ` (${Math.round(market.carscom_check.with_factors.in_range)}% after it, a second look at the same ads)` : ""}.
              The flag rule's numbers are for the rule as frozen before the Autotrader test; the collector check below says what changed after. The Dec 19 Autotrader row is
              the cleanest test of the site as it stands; see "A second fresh test" below.
            </p>
          </details>
        );
      })()}
      <h2 className="sr-only">The pieces</h2>
      <div className="how">
        {[
          ["Photo → car", "SigLIP (ViT-B/16) runs in your browser through transformers.js and compares your photo with about 400 car models: the ones in our data plus 50 exotics and performance cars (Lamborghini, Ferrari, McLaren, Bentley...), and with body styles and colors. You confirm the guess; the year always comes from you, since a photo can't show it."],
          ["Details → value", "Two gradient-boosted tree models (LightGBM) trained on about 170,000 Craigslist listings. One predicts the log of the price from make, model, age, mileage, condition, title, body, drive, fuel, color, state, cylinders and the car's price when new. The other predicts how much of its new price the car kept. The estimate blends the two, leaning on the second for models with few listings."],
          ["Rare and exotic cars", "For cars we have no listings of (a Rolls-Royce, a Saab), the estimate comes from the price when new and how much of it similar cars kept, with a wider range. Prices when new come from a dataset of 2001–2017 base MSRPs, and you can type your own for anything newer. Exotic supercars, the Porsche 911, Cayman and Boxster, the GT-R and track trims get a flag instead: today's ads for them run far above our 2021 data, so the app says its figure isn't reliable and shows what current ads asked."],
          ["Why this price", "Exact TreeSHAP values, computed in your browser, show how much each detail moved this car's estimate compared with an average car."],
          ["Likely range", "The range comes from the model's errors on validation cars at a similar price and of the same kind (over 15 years old, or with or without a known new price), so 80% of real prices land inside it (79.3% on the test set, 75-82% for every group we checked). Cheap and old cars get wider ranges because their prices vary more, and cars we've never seen get the widest."],
          ["Value over time", "The same model runs at every age from new to five years out, adding your own miles per year. The curve is smoothed so value never goes up with age."],
          ["For you feed", "Your style answers plus every car you open, save and value build a taste profile (makes, body styles, budget, mileage, what matters most). Older activity fades with a 21-day half-life."],
        ].map(([h, p], i) => (
          <div key={h}>
            <span className="step-n">{String(i + 1).padStart(2, "0")}</span>
            <h3>{h}</h3>
            <p>{p}</p>
          </div>
        ))}
      </div>

      <Kicker>Deal labels</Kicker>
      <p className="muted small">
        A label says where a price sits among real prices of similar cars: how far listings landed from our estimate in validation data, for cars at a similar price (or, for
        rare cars, priced from their new price). So a price inside the likely range is never called a steal or overpriced.
      </p>
      <div className="deal-key">
        {[
          ["A", "below the likely range: lower than 9 in 10 similar cars (check why)"],
          ["B", "lower than 3 in 4 similar cars"],
          ["C", "the middle half of prices for similar cars"],
          ["D", "higher than 3 in 4 similar cars, still in the likely range"],
          ["F", "above the likely range: higher than 9 in 10 similar cars"],
        ].map(([t, d]) => (
          <div key={t}>
            <DealTag tier={t} size="lg" />
            <span className="muted small">{d}</span>
          </div>
        ))}
      </div>

      {meta?.calibration && (
        <div className="panel">
          <Kicker>Does the 80% range hold up?</Kicker>
          <p className="muted small">
            Share of {meta.metrics.find((r) => r.set === "test").rows.toLocaleString()} test cars whose actual asking price landed inside the likely range, by kind of car. A range that's
            right on average can still be wrong for old cars or rare models, so we check each group; 80% is the target.
          </p>
          <table className="table">
            <thead>
              <tr>
                <th>Group</th>
                <th>Cars</th>
                <th>In range</th>
              </tr>
            </thead>
            <tbody>
              {meta.calibration.map((c) => (
                <tr key={c.group + c.label}>
                  <td>
                    {c.group}: {c.label}
                  </td>
                  <td>{c.rows.toLocaleString()}</td>
                  <td>{Math.round(c.coverage * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {market?.present_check && (
        <details className="panel fold">
          <summary>
            <span className="kicker">Checked against today's market</span>
            <span className="fold-hint">How the 2021 model is moved to today's prices, and every fresh dealer-ad test in order</span>
          </summary>
          <p className="muted small">
            Our listings are from 2021, so we checked today's estimates against Edmunds' average dealer list prices for {market.present_check.rows} used model years of{" "}
            {market.present_check.models} popular models (Raleigh, NC pages, viewed September to December 2026), pricing each at its average mileage. Moved only by the Manheim
            index, our estimates missed by a median {market.present_check.median_miss_before}%, and not at random: Toyotas and Hondas came in about a quarter low, Ford and Chevy
            trucks were close, and Teslas were high. So each brand group gets its own factor on top of the index, and each body type a smaller one (sedans needed a bigger move than
            trucks). On models held out of the fit, the median miss on these model-year averages fell to {market.present_check.median_miss_after_held_out_model}%. That's the error on
            an average across trims and mileages, not on a single car.
          </p>
          <table className="table">
            <thead>
              <tr>
                <th>Brands</th>
                <th>Models · model years</th>
                <th>Factor</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(market.groups).map((g) => (
                <tr key={g.label}>
                  <td>
                    {g.label}
                    {g.sampled.length > 1 && <span className="muted small"> ({g.sampled.map(makeName).join(", ")})</span>}
                  </td>
                  <td>
                    {g.models} · {g.rows}
                  </td>
                  <td>{signedPct(g.factor)}</td>
                </tr>
              ))}
              {Object.values(market.segments || {}).map((g) => (
                <tr key={g.label}>
                  <td>Then, for {g.label}</td>
                  <td>· {g.rows}</td>
                  <td>{signedPct(g.factor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {market.listing_check && (
            <>
              <p className="muted small">
                Then a test on single cars nothing was fit on: {market.listing_check.index_only.cars} individual dealer ads for {market.listing_check.models} model years in
                Dallas, Chicago, Los Angeles and Atlanta (Edmunds, October to December 2026), {market.listing_check.with_factors_unseen_models.cars} of them models the factors never
                saw. Each was priced from its year, trim, mileage and state.
              </p>
              <table className="table">
                <thead>
                  <tr>
                    <th>{market.listing_check.index_only.cars} ads</th>
                    <th>Typical miss</th>
                    <th>Lean</th>
                    <th>Inside the likely range</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Index only", market.listing_check.index_only],
                    ["With the factors", market.listing_check.with_factors],
                    ["Models the factors never saw", market.listing_check.with_factors_unseen_models],
                  ].map(([label, r]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td>{r.median_miss}%</td>
                      <td>{r.bias > 0 ? `${r.bias}% high` : `${Math.abs(r.bias)}% low`}</td>
                      <td>{Math.round(r.in_range)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {market.listing_check.with_factors.interval_90 && (
                <p className="muted small">
                  Ads on one page share a model year and a city, so their errors move together and this is closer to {market.listing_check.models} samples than{" "}
                  {market.listing_check.index_only.cars}. Resampling whole pages, the typical miss lands between {market.listing_check.with_factors.interval_90.median_miss[0]}% and{" "}
                  {market.listing_check.with_factors.interval_90.median_miss[1]}%, and the share inside the range between{" "}
                  {Math.round(market.listing_check.with_factors.interval_90.in_range[0])}% and {Math.round(market.listing_check.with_factors.interval_90.in_range[1])}% (90%
                  intervals). All three checks use Edmunds, and all measure asking prices.
                </p>
              )}
            </>
          )}
          {market.carscom_check && (
            <>
              <p className="muted small">
                <b>A test on a different site.</b> We looked at the Edmunds checks many times while building this, so they're no longer a clean test. On Dec 18 we froze
                everything and priced {market.carscom_check.with_factors.cars} dealer ads from Cars.com for {market.carscom_check.models} other model years (Pilot, Sienna,
                Murano, Traverse, Edge, Mazda3, Kona, Sportage, Impreza, Charger, ES 350, X3, Colorado, MDX, Q5, Avalon, Acadia) in nine other metros, none of them used before.
              </p>
              <table className="table">
                <thead>
                  <tr>
                    <th>{market.carscom_check.with_factors.cars} Cars.com ads</th>
                    <th>Typical miss</th>
                    <th>Lean</th>
                    <th>Inside the likely range</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Index only", market.carscom_check.index_only],
                    ["With the factors", market.carscom_check.with_factors],
                  ].map(([label, r]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td>{r.median_miss}%</td>
                      <td>{r.bias > 0 ? `${r.bias}% high` : `${Math.abs(r.bias)}% low`}</td>
                      <td>{Math.round(r.in_range)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small">
                Worse than on Edmunds, which is what a fresh test is for. The factors still help (typical miss {market.carscom_check.index_only.median_miss}% →{" "}
                {market.carscom_check.with_factors.median_miss}%) but now run {market.carscom_check.with_factors.bias}% high. One factor per brand group is too blunt: the
                Japanese-brand boost that fixed the Sienna, Avalon, Mazda3 and ES 350 put the 2018 Pilot about 31% high, and the German one did the same to a 2018 Q5 in Miami.
                The range was the bigger problem: only {Math.round(market.carscom_check.in_range_before_widening ?? 72)}% of these ads fell inside a range meant to hold 80%.
                {market.factor_sd &&
                  ` So for cars priced with a group factor, the range now also counts how far one model's market can sit from its brand's (a spread of 12% between held-out models in the Edmunds check, nothing taken from Cars.com). With that, it held ${Math.round(market.carscom_check.with_factors.in_range)}% of the Cars.com ads (and ${Math.round(market.listing_check?.with_factors?.in_range ?? 0)}% of the Edmunds ones). That was our second look at this test, so take it as checked once, not proven.`}
              </p>
            </>
          )}
          {market.fresh_check && (() => {
            const f = market.fresh_check, r = f.result, p = f.with_3_pasted_ads;
            return (
              <p className="muted small">
                <b>A second fresh test.</b> The widening above was judged on the same Cars.com ads that showed the problem, so on Dec 19 we wrote the test plan down first
                (<code>model/fresh_check.mjs</code>, committed before any ad was collected), then priced {r.cars} Autotrader dealer ads for {f.models} models none of our
                checks had used (Telluride, Ranger, Blazer, Compass, XC60, Pacifica, Ascent and others) around {f.pages} metros, with nothing changed. The typical miss was{" "}
                {r.median_miss}% (90% interval {r.interval_90.median_miss[0]}–{r.interval_90.median_miss[1]}%), with no overall lean ({r.bias}%), and{" "}
                {Math.round(r.in_range)}% of the asking prices fell inside the range (90% interval {Math.round(r.interval_90.in_range[0])}–{Math.round(r.interval_90.in_range[1])}%;{" "}
                {Math.round(f.in_range_before_widening)}% without the widening). So the widening helps, but on models we've never checked the range holds about two-thirds of
                prices, not 80%. Most of the miss is the model being off for one model as a whole: ads on the same page tend to miss the same way (for 2018–19 Jeep Compasses
                we came out 19–28% under what dealers ask, for 2017–18 Infiniti QX60s about 55% over). That's what pasting today's ads fixes. Worked out after the main result, not
                planned: scaling each estimate by the median of 3 other ads for the same model cut the typical miss from {p.median_miss_before}% to {p.median_miss_after}% on{" "}
                {p.cars} of the ads.
              </p>
            );
          })()}
          {market.range_calibration && (
            <p className="muted small">
              <b>So we widened the range (Dec 19 night).</b> The model's own estimates stay frozen; only the range changed. Using the 325 ads from the Dec 18 and Dec 19 tests
              (<code>model/range_calibrate.mjs</code>), the allowance for how far one model can sit from where we put it went from 12% to 17%, the smallest step that put 80% of
              those ads inside the range (it had held 73%). It also started applying to every car, including makes outside the brand groups such as Volvo, which had no
              widening at all. And pasting today's ads got its own, tighter range: once 3 or more are in use, about −18% to +23% around the number they give. Both were fit
              on those ads, so they stopped counting as tests, and a third test, planned before its ads were collected, checked them.
            </p>
          )}
          {market.third_check && (() => {
            const t = market.third_check, r = t.result;
            return (
              <p className="muted small">
                <b>The third test.</b> Planned before collecting (<code>model/third_check.mjs</code>, committed with the widened range), on {r.cars} Autotrader dealer ads for{" "}
                {t.models} more models none of our checks had used (Tundra, Ram 2500, Suburban, Yukon, Passat, RDX, XC90 and others; X5s and Legacys had none listed near their
                metros) around {t.pages} metros, with nothing changed. This set went the other way: the typical miss was {r.median_miss}%, and {Math.round(r.in_range)}% of
                asking prices fell inside the range (90% interval {Math.round(r.interval_90.in_range[0])}–{Math.round(r.interval_90.in_range[1])}%), more than the 80% it's
                built for; the range as it was before would have held {Math.round(r.in_range_before_tonight)}%. The pasted-ads range held {Math.round(t.pasted.in_range)}%, but
                pasting didn't lower the typical miss here ({t.pasted.median_miss}% against {r.median_miss}%): the model wasn't far off for these models, so the ads mostly added
                their own noise. As planned, nothing was refit on this test. One set of 13–17 models swings a lot (typical misses of 11.8%, 17.8% and {r.median_miss}%), which is why the
                home page quotes all the fresh ads together. How far off the model is depends mostly on which model you have, and that's what checking today's ads catches.
              </p>
            );
          })()}
          {market.range_calibration?.history?.length > 1 && (() => {
            const rc = market.range_calibration, s = rc.in_range_after;
            return (
              <p className="muted small">
                <b>Then we refit the range on all three tests (Dec 20).</b> With one set of models running 72% inside the range and another 94.5%, {rc.ads} ads across{" "}
                {rc.pages} search pages give a steadier answer than any one test. The same rule (the smallest step that puts 80% inside) moved the allowance from{" "}
                {Math.round(rc.factor_sd_before * 100)}% to {Math.round(rc.factor_sd * 100)}%: {Math.round(s.all)}% of all {rc.ads} ads inside (it had been{" "}
                {Math.round(rc.in_range_before.all)}%), though still {Math.round(s["Autotrader, Dec 19"])}% for the Dec 19 models and {Math.round(s["Autotrader, Dec 20"])}% for the
                Dec 20 ones. The spread of the per-page misses, which measures the same thing directly, is {Math.round(rc.page_lean_sd * 100)}%. The pasted-ads range became{" "}
                {Math.round((Math.exp(rc.pasted.q10) - 1) * 100)}% to +{Math.round((Math.exp(rc.pasted.q90) - 1) * 100)}%. All three tests are spent now.
                {market.fourth_check ? " A fourth test checks the result below." : " A fourth test, planned before its ads are collected (model/fourth_check.mjs), checks it."}
              </p>
            );
          })()}
          {market.fourth_check && (() => {
            const t = market.fourth_check, r = t.result, fp = market.fresh_pooled;
            return (
              <p className="muted small">
                <b>The fourth test (Dec 20, overnight).</b> Planned before collecting (<code>model/fourth_check.mjs</code>, committed with the refit), on {r.cars} Autotrader
                dealer ads for {t.models} more unused models (Titan, Armada, Terrain, Journey, Cruze, Trax, Q7, XT5, GLC, X1, Sequoia and others; no 2019–20 Accents were
                listed near Mobile or Tallahassee) around 30 new metros. The typical miss was {r.median_miss}% (90% interval {r.interval_90.median_miss[0]}–
                {r.interval_90.median_miss[1]}%), and we ran high: the middle ad was priced about 10% below our estimate. {Math.round(r.in_range)}% of asking prices fell
                inside the range (interval {Math.round(r.interval_90.in_range[0])}–{Math.round(r.interval_90.in_range[1])}%), short of the 80% it's built for; the range from
                before the refit would have held {Math.round(r.in_range_before_refit)}%. Most of the shortfall is three models we put well above their ads: Nissan Armadas by
                about 60%, Audi Q7s by about 39% and Nissan Titans by about 24%. Pasting 3 of today's ads fixed most of it: the typical miss fell to {t.pasted.median_miss}%,
                and {Math.round(t.pasted.in_range)}% of asking prices fell inside the pasted range. As planned, nothing was refit on this test.
                {!market.fifth_check && (
                  <>
                    {" "}Across all {fp?.ads} fresh ads in four tests, the typical miss is {fp?.median_miss}%, and {fp?.pasted.after}% after pasting 3 ads
                    (<code>model/fresh_pooled.mjs</code>); that's the number the home page quotes.
                  </>
                )}
              </p>
            );
          })()}
          {market.make_calibration && market.make_factors && (() => {
            // the fit as the fifth test checked it (make_calibration.previous once refit afterwards)
            const mc = market.make_calibration.previous?.leave_one_model_out ? market.make_calibration.previous : market.make_calibration;
            const lo = mc.leave_one_model_out.fresh_ads;
            const factors = mc.factors || Object.fromEntries(Object.entries(market.make_factors).map(([k, v]) => [k, v.factor]));
            const big = Object.entries(factors)
              .filter(([, f]) => Math.abs(f - 1) >= 0.05)
              .sort((a, b) => a[1] - b[1])
              .map(([mk, f]) => `${makeName(mk)} ${signedPct(f)}`);
            return (
              <p className="muted small">
                <b>Then a correction for each make (Dec 20, overnight).</b> The Japanese brand factor was fit mostly on Toyotas and Hondas, which have held their value, and
                across all four tests every Nissan and Infiniti model came out high (Murano by 7%, Armada by 60%). So each make now gets its own correction on top of its
                group's, fit on every dealer-price set we have, all of them already spent: {mc.models} models (<code>model/make_calibrate.mjs</code>). It's shrunk toward no
                change by how much makes really differ (about {Math.round(mc.tau * 100)}%) against how much models within one make do (about {Math.round(mc.s * 100)}%), so a
                make with one model barely moves. The ones that moved 5% or more: {big.join(", ")}. Leaving one model out at a time, it lowered the typical miss on the four
                tests' ads from {lo.median_miss_before}% to {lo.median_miss_after}% and raised the share inside the range from {Math.round(lo.in_range_before)}% to{" "}
                {Math.round(lo.in_range_after)}%: a modest gain on average, bigger for the makes it moves most.{" "}
                {market.fifth_check
                  ? "A fifth test checks it below."
                  : "A fifth test, planned before its ads are collected (model/fifth_check.mjs), checks it on 15 models no set has used."}
              </p>
            );
          })()}
          {market.fifth_check && (() => {
            const t = market.fifth_check, r = t.result, d = t.by_direction, fp = market.fresh_pooled;
            return (
              <p className="muted small">
                <b>The fifth test (Dec 20, late night).</b> Planned before collecting (<code>model/fifth_check.mjs</code>, committed with the make correction), on {r.cars}{" "}
                Autotrader dealer ads for {t.models} more unused models around 30 new metros, picked so the correction is tested where it moves prices: Kicks, Versa, Q50, A3,
                Legacy, Ridgeline and Passport down; EcoSport, Impala, Canyon and S60 up; C-HR, Sedona, CX-3 and MKZ about unchanged. The smaller markets gave fewer ads than
                planned (5 of the 30 pages had none within 100 miles, and one only repeated ads from the page before). On average the correction did what it was meant to: the typical miss was {r.median_miss}% with it and{" "}
                {r.median_miss_without}% without (90% interval for the gain {r.interval_90.miss_lowered_by[0]}–{r.interval_90.miss_lowered_by[1]} points), and{" "}
                {Math.round(r.in_range)}% of asking prices fell inside the range against {Math.round(r.in_range_without)}% without. Where it lowered prices it worked well:{" "}
                {d.down.median_miss_without}% → {d.down.median_miss}%, and {Math.round(d.down.in_range_without)}% → {Math.round(d.down.in_range)}% inside the range. Where it
                raised them it hurt: {d.up.median_miss_without}% → {d.up.median_miss}%, almost all from Ford EcoSports, which we already priced 57–86% above their ads and
                the Ford factor pushed higher. That's a model-level miss no make factor can fix; pasting today's ads can, and here it brought the typical miss to{" "}
                {t.pasted.median_miss}%.
                {!market.sixth_check && (
                  <>
                    {" "}Across all {fp?.ads} fresh ads in five tests, each priced as the site stood that day, the typical miss is {fp?.median_miss?.toFixed(1)}%, and{" "}
                    {fp?.pasted.after}% after pasting 3 ads (<code>model/fresh_pooled.mjs</code>); that's the number the home page quotes.
                  </>
                )}
              </p>
            );
          })()}
          {market.make_calibration?.previous?.factors && (() => {
            const mc = market.make_calibration, prev = mc.previous.factors, now = market.make_factors, lo = mc.leave_one_model_out.fresh_ads;
            const moved = Object.keys(now)
              .filter((k) => prev[k] != null && Math.abs(now[k].factor - prev[k]) >= 0.02)
              .sort((a, b) => now[a].factor - now[b].factor)
              .map((k) => `${makeName(k)} ${signedPct(prev[k])} → ${signedPct(now[k].factor)}`);
            const big = Object.entries(now)
              .filter(([, f]) => Math.abs(f.factor - 1) >= 0.05)
              .sort((a, b) => a[1].factor - b[1].factor)
              .map(([mk, f]) => `${makeName(mk)} ${signedPct(f.factor)}`);
            return (
              <p className="muted small">
                <b>Then the make factors were refit with the fifth test's ads (Dec 20, late night).</b> Same procedure, now on {mc.models} models. With more models per make
                the between-make spread came out smaller (about {Math.round(mc.tau * 100)}%), so corrections are shrunk harder toward none, and the new models moved some of
                them too. The ones that changed: {moved.join(", ")}. The
                ones still 5% or more: {big.join(", ")}. Leaving one model out at a time over all five tests' ads, the typical miss goes from {lo.median_miss_before}% to{" "}
                {lo.median_miss_after}%. {market.sixth_check ? "A sixth test, planned before its ads were collected, checks this version below." : "This version hasn't had a fresh test of its own; the fifth test above checked the one before it."}
              </p>
            );
          })()}
          {market.sixth_check && (() => {
            const t = market.sixth_check, r = t.result, g = t.by_group.moved, fp = market.fresh_pooled, ft = fp?.tests?.["Autotrader, Dec 20 early morning"];
            return (
              <p className="muted small">
                <b>The sixth test (Dec 20, early morning).</b> Planned before collecting (<code>model/sixth_check.mjs</code>, committed with the refit), on {r.cars} Autotrader
                dealer ads for {t.models} more unused models (Rogue Sport, QX50, QX80, A6, Q3, Focus, Taurus, Sonic, Fit, Mazda6, Veloster and MKC; no 2019–20 Sparks or
                2018–19 Rios or LaCrosses were listed with a price within 100 miles of their metros) around 30 new metros. With the refit factors the typical miss was{" "}
                {r.median_miss}%, against {r.median_miss_previous}% with the factors the fifth test checked and {r.median_miss_without}% with no make correction. The refit's
                edge over the earlier factors is within the noise (90% interval {String(r.interval_90.miss_lowered_vs_previous[0]).replace("-", "−")} to{" "}
                {String(r.interval_90.miss_lowered_vs_previous[1]).replace("-", "−")} points), so by the planned rule it stays. {Math.round(r.in_range)}% of asking prices fell inside the range, right at the 80% it's built for (
                {Math.round(r.in_range_previous)}% with the earlier factors, {Math.round(r.in_range_without)}% with none). For the makes the refit moved: {g.median_miss}%,
                against {g.median_miss_previous}% and {g.median_miss_without}%. Pasting 3 ads didn't help this time ({ft?.pasted.before}% → {ft?.pasted.after}%): the model
                wasn't far off for them.
                {!market.tenth_check && (
                  <>
                    {" "}Across all {fp?.ads} fresh ads in six tests, each priced as the site stood that day, the typical miss is {fp?.median_miss?.toFixed(1)}%, and{" "}
                    {fp?.pasted.after}% after pasting 3 ads (<code>model/fresh_pooled.mjs</code>); that's the number the home page quotes.
                  </>
                )}
              </p>
            );
          })()}
          {market.model_calibration && market.model_factors && (() => {
            // the fit as the seventh test checked it (model_calibration.previous once refit afterwards)
            const mc = market.model_calibration.previous?.leave_one_page_out ? { ...market.model_calibration.previous, viewed: market.model_calibration.viewed } : market.model_calibration;
            const lo = mc.leave_one_page_out.model_seen_elsewhere;
            const factors = mc.factors || Object.fromEntries(Object.entries(market.model_factors).map(([k, v]) => [k, v.factor]));
            const big = Object.entries(factors)
              .filter(([, f]) => Math.abs(f - 1) >= 0.12)
              .sort((a, b) => a[1] - b[1])
              .map(([k, f]) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])} ${signedPct(f)}`);
            return (
              <p className="muted small">
                <b>Then a correction for each model we've priced (Dec 20, early morning).</b> After every brand and make move, the biggest misses left are whole models: we
                put Ford EcoSports and Nissan Armadas well above their ads, and Chevy Impalas and Ford Rangers below. Pasting today's ads fixes that for one car. This does it
                ahead of time for the {mc.models} models our tests and the Edmunds sets have priced ({mc.ads.toLocaleString()} dealer ads and {mc.pages} search pages,
                viewed {mc.viewed}; <code>model/model_calibrate.mjs</code>). Each search page gives a lean, and a model's correction is their average, shrunk toward none by
                how much models really differ (about {Math.round(mc.tau * 100)}%) against how much two pages of the same model do (about {Math.round(mc.s * 100)}%), so a
                model seen on one thin page barely moves. The ones of 12% or more: {big.join(", ")}. Leaving one page out at a time, for ads of a model seen on other pages
                the typical miss went from {lo.median_miss_before}% to {lo.median_miss_after}% and the share inside the range from {Math.round(lo.in_range_before)}% to{" "}
                {Math.round(lo.in_range_after)}%. Models seen nowhere else don't change. These corrections are only as current as the ads behind them, and will go stale
                as the market moves.{" "}
                {market.seventh_check
                  ? "A seventh test checks them below."
                  : "A seventh test, planned before its ads are collected (model/seventh_check.mjs), checks them on new ads for 15 of these models, at model years already priced and not."}
              </p>
            );
          })()}
          {market.seventh_check && (() => {
            const t = market.seventh_check, r = t.result, a = t.by_group.years_priced, b = t.by_group.years_new;
            return (
              <p className="muted small">
                <b>The seventh test (Dec 20, morning).</b> Planned before collecting (<code>model/seventh_check.mjs</code>, committed with the model corrections), on{" "}
                {r.cars} Autotrader dealer ads for {t.models} models that have a correction, around 30 metros no search had used: EcoSport, QX60, Pathfinder, Model 3,
                Compass, Ranger, Malibu and Prius at model years we'd priced, and Armada, Q7, Tacoma, GLC, Impala, Mazda6 and Focus at years we hadn't. With the
                corrections the typical miss was {r.median_miss}%, against {r.median_miss_previous}% without them (make factors only) and {r.median_miss_without}% with no make
                or model correction; the gain over the site before has a 90% interval of {r.interval_90.miss_lowered_vs_previous[0]} to{" "}
                {r.interval_90.miss_lowered_vs_previous[1]} points. {Math.round(r.in_range)}% of asking prices fell inside the range, against{" "}
                {Math.round(r.in_range_previous)}% without. It held at model years we'd never priced ({b.median_miss.toFixed(1)}% against {b.median_miss_previous.toFixed(1)}%) about as
                well as at ones we had ({a.median_miss.toFixed(1)}% against {a.median_miss_previous.toFixed(1)}%). One caveat: these 15 were picked from models with a correction, several of them the biggest,
                so the gain here is larger than a typical car would see (leaving one page out above, 11.7% → 10.6% across all of them). For the same reason this test stays
                out of the pooled number the home page quotes. A few odd ads are in it as collected: two QX60s listed at $2,900 and $2,750, and Focus RSs at $27–29k.
              </p>
            );
          })()}
          {market.model_calibration?.previous?.factors && (() => {
            // the fit after the seventh test (stored once it was refit again after the eighth)
            const live = market.model_calibration, mc = live.after_seventh ?? live, prev = live.previous.factors, lo = mc.leave_one_page_out.model_seen_elsewhere;
            const now = mc.factors ? Object.fromEntries(Object.entries(mc.factors).map(([k, f]) => [k, { factor: f }])) : market.model_factors;
            const nm = (k) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])}`;
            const moved = Object.keys(now)
              .filter((k) => prev[k] != null && Math.abs(now[k].factor - prev[k]) >= 0.02)
              .sort((a, b) => now[a].factor - now[b].factor)
              .map((k) => `${nm(k)} ${signedPct(prev[k])} → ${signedPct(now[k].factor)}`);
            return (
              <p className="muted small">
                <b>Then the model corrections were refit with the seventh test's ads (Dec 20, morning).</b> Same procedure, with one screen added: an ad priced under 0.4 or
                over 2.5 times our estimate is left out of the fit (the same screen the paste step uses), so the $2,900 QX60s and the Focus RSs don't drag their models.
                They stay in the seventh test's score as collected. {mc.models} models, {mc.ads.toLocaleString()} dealer ads. The ones that moved 2 points or more:{" "}
                {moved.join(", ")}. Leaving one page out over everything, ads of a model seen on other pages go from {lo.median_miss_before}% to {lo.median_miss_after}%.{" "}
                {live.after_seventh
                  ? "The eighth test below ran with this version, on models it has no correction for."
                  : "This version hasn't had a fresh test of its own; the seventh test checked the one before it."}
              </p>
            );
          })()}
          {market.eighth_check && (() => {
            const t = market.eighth_check, r = t.result, h = t.by_group.heavy_duty_trucks, o = t.by_group.everything_else;
            return (
              <p className="muted small">
                <b>The eighth test (Dec 20, evening).</b> Every test before it was picked to check one change. This one measures the site as it stood, on the cars most
                likely to be typed in with no model correction yet: the 15 most common models in our 2021 listings without one (F-250, Silverado 2500HD, Ram 3500, Town &
                Country, X5, Escalade, Chrysler 200, Patriot, Fiesta, E-Class, Flex, Golf, Leaf, Accent, CTS), planned before collecting (<code>model/eighth_check.mjs</code>),
                around 30 metros no search had used. Many were thin: no 2018–19 Leafs within 100 miles of Bend or Yakima, one Fiesta around the two Iowa metros and one Accent
                around the two Mississippi ones, so {r.cars} ads for {t.models} models. The typical miss was {r.median_miss}% (90% interval {r.interval_90.median_miss[0]} to{" "}
                {r.interval_90.median_miss[1]}) and {Math.round(r.in_range)}% of asking prices fell inside the range. Most of that is heavy-duty pickups: {h.cars} ads, a{" "}
                {h.median_miss}% typical miss and {Math.round(h.in_range)}% inside, with Ram 3500s asking 30–40% more than we said and Silverado 2500HDs about 20% less.
                Everything else came in at {o.median_miss}% and {Math.round(o.in_range)}% inside, near the pooled number, though Jeep Patriots asked about a third more than
                we said. The make corrections didn't help these models ({r.median_miss_without}% without them, an interval of {String(r.interval_90.miss_lowered_by[0]).replace("-", "−")} to{" "}
                {String(r.interval_90.miss_lowered_by[1]).replace("-", "−")} points). Like the seventh, it stays out of the pooled number, since it was picked from the half of the market we haven't
                corrected. The first 18 pages were read by script in Chrome; the last 12, from Annapolis on, by hand from the same pages in a cloud browser with the same
                rules, after the laptop running Chrome went to sleep.
              </p>
            );
          })()}
          {market.model_calibration?.after_seventh && market.eighth_check && (() => {
            // the fit after the eighth test (stored once it was refit again after the ninth)
            const live = market.model_calibration, mc = live.after_eighth ?? live, base = market.eighth_check.model_factors_version;
            const now = mc.factors
              ? Object.fromEntries(Object.entries(mc.factors).map(([k, f]) => [k, { factor: f, spread: mc.spreads?.[k] }]))
              : market.model_factors;
            const ev = mc.leave_one_page_out.by_set?.["Autotrader, Dec 20 evening"], sp = mc.leave_one_page_out.range_spread;
            const nm = (k) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])}`;
            const added = Object.keys(now)
              .filter((k) => base[k] == null && Math.abs(now[k].factor - 1) >= 0.05)
              .sort((a, b) => now[a].factor - now[b].factor)
              .map((k) => `${nm(k)} ${signedPct(now[k].factor)}`);
            const wide = Object.entries(now)
              .filter(([, f]) => f.spread >= 1.3)
              .sort((a, b) => b[1].spread - a[1].spread)
              .map(([k, f]) => `${nm(k)} ×${f.spread.toFixed(2)}`);
            return (
              <p className="muted small">
                <b>Then the eighth test's ads went into the model corrections, and ranges got a spread per model (Dec 20, evening).</b> Same refit, now {mc.models} models
                and {mc.ads.toLocaleString()} dealer ads. New corrections of 5% or more: {added.join(", ")} (the Accent's and Fiesta's rest on one ad each, so they're
                shrunk the most). Leaving one page out, the eighth test's ads go from{" "}
                {ev?.median_miss_before}% to {ev?.median_miss_after}%, and {Math.round(ev?.in_range_before)}% to {Math.round(ev?.in_range_after)}% inside the range. A correction
                moves the middle, but heavy-duty pickups also scatter twice as much as other models around it (diesel or gas, work truck or King Ranch), so one range width
                can't hold 80% of them. So each model's range is now widened by how far its ads sit from their page's middle compared with all ads (typically{" "}
                {sp?.typical_distance_from_page_middle}%), shrunk toward none for models with few ads, never narrowed and capped at 1.5×. Widest: {wide.join(", ")}. Leaving
                one page out, heavy-duty pickups inside the range go from {Math.round(sp?.heavy_duty_pickups.in_range_before)}% to{" "}
                {Math.round(sp?.heavy_duty_pickups.in_range_after)}%, and all ads from {sp?.in_range_before}% to {sp?.in_range_after}%, with the average range{" "}
                {Math.round((sp?.mean_half_width_after / sp?.mean_half_width_before - 1) * 100)}% wider.{" "}
                {market.ninth_check ? "The ninth test below checks both." : "Neither change has had a fresh test yet."}
              </p>
            );
          })()}
          {market.ninth_check && (() => {
            const t = market.ninth_check, r = t.result, a = t.rule_refit, b = t.rule_spread, h = t.by_group.heavy_duty_pickups, n = t.by_group.newly_corrected, w = t.by_group.spread_only;
            const neg = (x) => String(x).replace("-", "−");
            return (
              <p className="muted small">
                <b>The ninth test (Dec 20, before midnight).</b> Planned before collecting (<code>model/ninth_check.mjs</code>), with two rules written down first, on{" "}
                {r.cars} Autotrader dealer ads around 30 metros no search had used: heavy-duty pickups at model years the eighth test didn't price (2016–17 and 2020–21
                F-250s and Ram 3500s, 2016–17 Silverado 2500HDs), the models that refit newly corrected at other years (Patriot, E-Class, X5, Flex, Accent, Fiesta, Golf),
                and three models whose range it widened (EcoSport, Blazer, Pathfinder). Small markets were thin again: 7 of the 30 pages had nothing within 100 miles. As
                deployed the typical miss was {r.median_miss}% (90% interval {r.interval_90.median_miss[0].toFixed(1)} to {r.interval_90.median_miss[1].toFixed(1)}), against{" "}
                {r.median_miss_previous}% for the site before the eighth refit and {r.median_miss_without}% with no model corrections, and {Math.round(r.in_range)}% of asking
                prices fell inside the range. Heavy-duty pickups: {h.median_miss}% and {Math.round(h.in_range)}% inside. Newly corrected models: {n.median_miss}% against{" "}
                {n.median_miss_previous}% before. First rule: the refit's corrections stay unless their gain is clearly negative. On the {a.ads} ads they apply to it was{" "}
                {a.median_miss_previous}% → {a.median_miss}%, an interval of {neg(a.gain_interval_90[0])} to {a.gain_interval_90[1]} points, so they stay (the same
                without two E-Class ads that were also in the eighth test, since that search overlapped its 2018 model year: {t.rule_refit_without_earlier_ads.median_miss_previous.toFixed(1)}% →{" "}
                {t.rule_refit_without_earlier_ads.median_miss.toFixed(1)}%). Second rule: the range spread stays only if it brings coverage closer to 80%. On the {b.ads} ads of models it
                widens, {Math.round(b.in_range)}% fell inside with it and {Math.round(b.in_range_no_spread)}% without. Once the corrections moved the middle, the plain range
                was already about right, so the spread overshot, and by the rule it came out. Heavy-duty pickups held {Math.round(h.in_range_no_spread)}% inside without it.
                These were picked models, so this test stays out of the pooled number too.
              </p>
            );
          })()}
          {market.model_calibration?.after_eighth && market.ninth_check && (() => {
            // the fit as it stood after the ninth test (model_calibration.after_ninth once refit again)
            const live = market.model_calibration, mc = live.after_ninth ? { ...live.after_ninth, after_eighth: live.after_eighth } : live, base = live.after_eighth.factors;
            const now = live.after_ninth ? Object.fromEntries(Object.entries(live.after_ninth.factors).map(([k, f]) => [k, { factor: f }])) : market.model_factors;
            const ev = mc.leave_one_page_out.by_set?.["Autotrader, Dec 20 before midnight"];
            const nm = (k) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])}`;
            const moved = Object.keys(now)
              .filter((k) => base[k] != null && Math.abs(now[k].factor - base[k]) >= 0.03)
              .sort((a, b) => now[a].factor - now[b].factor)
              .map((k) => `${nm(k)} ${signedPct(base[k])} → ${signedPct(now[k].factor)}`);
            return (
              <p className="muted small">
                <b>So the spread came out, and the ninth test's ads went into the corrections (Dec 20, late).</b> Ranges are back to the plain widening for every car.
                Refit the same way, {mc.models} models and {mc.ads.toLocaleString()} dealer ads. With more pages, the spread between models came out smaller (about{" "}
                {Math.round(mc.tau * 100)}%, from {Math.round(mc.after_eighth.tau * 100)}%), so every correction is shrunk a little harder. Moved 3 points or more: {moved.join(", ")}. Leaving one page out, the
                ninth test's ads go from {ev?.median_miss_before}% to {ev?.median_miss_after}%. {live.after_ninth ? "The tenth test below ran with it." : "This version hasn't had a fresh test of its own."}
              </p>
            );
          })()}
          {market.tenth_check && (() => {
            const t = market.tenth_check, r = t.result, fp = market.fresh_pooled, mus = t.by_model?.["ford mustang"];
            return (
              <p className="muted small">
                <b>The tenth test (Dec 21): a random draw.</b> The seventh to ninth tests picked their models to check one change, and the ones before used models no check had
                touched yet, so none said how the site does on the cars people are most likely to type in. This one drew 15 models at random, weighted by how many 2021 listings each has, with a model-year pair and two of 30 unused
                metros each, all from a seed fixed in <code>model/tenth_check.mjs</code> before any ad was collected: Wrangler, Ram 2500, Accord, Optima, Mustang, Explorer,
                Acadia, Tundra, Soul, CR-V, F-150, RAV4, Sierra 1500, Q5 and Jetta. {r.cars} dealer ads (no 2016–17 Optimas within 100 miles of either of its metros). As
                deployed, the typical miss was {r.median_miss}% (90% interval {r.interval_90.median_miss[0].toFixed(1)} to {r.interval_90.median_miss[1].toFixed(1)}) and{" "}
                {Math.round(r.in_range)}% of asking prices fell inside the range ({Math.round(r.interval_90.in_range[0])}–{Math.round(r.interval_90.in_range[1])}%). Every drawn
                model already had a correction, and here they barely mattered: {r.median_miss_no_model}% without the model corrections, {r.median_miss_neither}% with neither
                make nor model corrections. Common models were already close. The biggest misses: Shelby GT350s among the Mustangs ({mus?.median_miss}% on that page; the site
                flags GT350s as collector cars when the trim is entered in full, but these scripts pass only a trim's first word, as every earlier test did, so they count
                here), and Ram 2500s around Twin Falls. Pasting 3 ads didn't help ({t.pasted.median_miss}% against {t.pasted.median_miss_before}%): when the estimate is already
                close, three other asking prices add noise. The range held more than the 80% it's built for, so it's wider than it needs to be for common models. Because
                nothing picked these models, this test joins the pooled number{!market.eleventh_check && <>: {fp.ads.toLocaleString()} ads, {fp.median_miss}%</>}.
              </p>
            );
          })()}
          {market.model_calibration?.after_ninth && market.model_calibration.leave_one_page_out?.range_for_corrected_models && (() => {
            // as it stood after the tenth test (the fit since has moved on; after_tenth keeps that one)
            const c = market.model_calibration, rc = (c.after_tenth ?? c).leave_one_page_out.range_for_corrected_models, before = c.after_ninth.factors;
            const then = c.after_tenth?.factors ?? Object.fromEntries(Object.entries(market.model_factors).map(([k, v]) => [k, v.factor]));
            const pct = (f) => `${f >= 1 ? "+" : "−"}${Math.abs(Math.round((f - 1) * 100))}%`;
            const moved = ["ram|2500", "toyota|tundra", "jeep|wrangler", "ford|mustang"].filter((k) => then[k] && before[k]);
            const name = { "ram|2500": "Ram 2500", "toyota|tundra": "Tundra", "jeep|wrangler": "Wrangler", "ford|mustang": "Mustang" };
            return (
              <p className="muted small">
                <b>Narrower ranges for corrected models, and a refit (Dec 21, early morning).</b> The range carries doubt about how far each model's price moved since
                2021 (an sd of {Math.round(rc.factor_sd_before * 100)}% in log price). For a model we've already corrected from dealer ads, part of that doubt is gone:
                leaving each page out of its model's correction, those ads held {Math.round(rc.in_range_before)}% inside a range built for 80%, and the tenth test's held{" "}
                {Math.round(market.tenth_check?.result.in_range)}%. So corrected models now use an sd of {Math.round(rc.factor_sd * 100)}%, the smallest at which those
                spent ads held 80% ({rc.in_range}%); on them the range's half-width falls from about {Math.round(rc.mean_half_width_before)}% to{" "}
                {Math.round(rc.mean_half_width)}%. The corrections were refit with the tenth test's ads at the same time, leaving out ads the site treats as collector
                cars once the whole trim is typed (the Shelby GT350s). The moves of 2 points or more:{" "}
                {moved.map((k) => `${name[k]} ${pct(then[k])} (from ${pct(before[k])})`).join(", ")}. {market.eleventh_check ? "The eleventh test below checks both." : "Neither change has been checked on new ads yet; an eleventh test, planned before collecting, does that."}
              </p>
            );
          })()}
          {market.eleventh_check && (() => {
            const t = market.eleventh_check, r = t.result, iv = r.interval_90, rr = t.rule_range, rf = t.rule_refit, fp = market.fresh_pooled;
            const nTests = numberWord(Object.keys(fp?.tests || {}).length);
            const neg = (x) => String(x).replace("-", "−");
            return (
              <p className="muted small">
                <b>The eleventh test (Dec 21, early morning): a second random draw.</b> Planned and committed before any ad was collected, with two rules, one for each
                change above. Same frame as the tenth, a new seed, and a model drawn again kept off the tenth test's model years: 2018–19 Silverado 2500HD and Accord,
                2016–17 RAV4, 2015–16 Soul, Wrangler, Impala and Outback, 2019–20 Highlander, Expedition and Odyssey, 2017–18 Silverado 1500 and Ram 3500, 2018–19 Prius
                and A4, and 2016–17 Focus, around 30 unused metros. Small metros were thin: 8 of the 30 pages had no dealer ad within 100 miles (no 2015–16 Outbacks near
                either of its metros) and several had one or two, so {r.cars} ads on {t.models} models. None repeated an ad from an earlier test and none was a collector
                car. As deployed, the typical miss was {r.median_miss}% (90% interval {iv.median_miss[0].toFixed(1)} to {iv.median_miss[1].toFixed(1)}) and{" "}
                {r.in_range}% of asking prices fell inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). With the old, wider range it would have been{" "}
                {rr.in_range_wide}%; {r.in_range}% is closer to the 80% the range is built for, so by the first rule the narrower range{" "}
                {rr.narrower_stays ? "stays" : "comes out"} (half-width {Math.round(rr.mean_half_width)}% instead of {Math.round(rr.mean_half_width_wide)}%). With the
                corrections the tenth test ran with, the typical miss was {rf.median_miss_previous}%; the refit's gain has a 90% interval of {neg(rf.interval_90_gain[0])}{" "}
                to {rf.interval_90_gain[1]} points, not wholly below zero, so by the second rule it {rf.refit_stays ? "stays" : "comes out"}. Without any model correction
                these ads missed by {r.median_miss_no_model}%, and with neither make nor model corrections by {r.median_miss_neither}%: for these models the make
                corrections alone pushed prices the wrong way, and the model corrections, fit on top of them, more than undo it. Pasting 3 ads: {t.pasted.median_miss}%
                against {t.pasted.median_miss_before}% before ({t.pasted.cars} ads). Unpicked, so it joins the pooled number
                {market.twelfth_check ? "." : <>: {nTests} tests, {fp.ads.toLocaleString()} ads, {fp.median_miss}%, and {fp.pasted.after.toFixed(1)}% after pasting.</>}
              </p>
            );
          })()}
          {market.model_calibration?.after_tenth && market.paste && (() => {
            // as it stood after the eleventh test (model_calibration.after_eleventh once refit again)
            const c = market.model_calibration, fit = c.after_eleventh ?? c, base = c.after_tenth.factors, lo = fit.leave_one_page_out, rc = lo.range_for_corrected_models, pc = lo.paste;
            const now = c.after_eleventh ? Object.fromEntries(Object.entries(c.after_eleventh.factors).map(([k, f]) => [k, { factor: f }])) : market.model_factors;
            const pasteThen = c.after_eleventh?.paste ?? market.paste;
            const nm = (k) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])}`;
            const moved = Object.keys(now).filter((k) => base[k] != null && Math.abs(now[k].factor - base[k]) >= 0.03);
            const big = [...moved].sort((a, b) => Math.abs(now[b].factor - base[b]) - Math.abs(now[a].factor - base[a])).slice(0, 6).map((k) => `${nm(k)} ${signedPct(base[k])} → ${signedPct(now[k].factor)}`);
            const n0 = pasteThen.n0, pull = (n) => Math.round((n / (n + n0)) * 100);
            return (
              <p className="muted small">
                <b>Corrections weighted by their ads, a narrower range again, and a gentler paste step (Dec 21, night).</b> Three changes, all fit on the eleven spent
                tests. First, a search page now counts toward its model's correction by how many ads it has. A page with one ad used to count as much as a page with twelve
                (one 2018 A4 around Walla Walla had moved the A4's correction by 10 points); now each page is weighted by the spread between pages plus its ads' own
                scatter divided by their number. Leaving one page out, the miss on models seen elsewhere goes from 10.4% (unweighted, same ads) to{" "}
                {lo.model_seen_elsewhere.median_miss_after.toFixed(1)}%. The corrections come out stronger: {moved.length} models moved 3 points or more, the most{" "}
                {big.join(", ")}. Second, with those corrections the sd for a corrected model's range comes out at {Math.round(rc.factor_sd * 100)}% (it was 7%), at which
                the spent ads held {rc.in_range}%. Third, pasting: our estimate now moves only part of the way toward the pasted ads, n / (n + {n0}) of it with n ads
                ({pull(3)}% with 3, {pull(10)}% with 10). On the spent pages, with each page left out of its model's correction, going all the way toward 3 ads missed by{" "}
                {pc.median_miss_full_pull}%, not pasting {pc.median_miss_no_paste}%, and going part way {pc.median_miss}%; the pasted range was refit around that number.
                Collector cars still go all the way.{" "}
                {market.twelfth_check ? "The twelfth test below checks all three." : "None of this has been checked on new ads yet; a twelfth test, planned before collecting, does that."}
              </p>
            );
          })()}
          {market.twelfth_check && (() => {
            const t = market.twelfth_check, r = t.result, iv = r.interval_90, rc = t.rule_corrections, rr = t.rule_range, rp = t.rule_paste, fp = market.fresh_pooled;
            const nTests = numberWord(Object.keys(fp?.tests || {}).length);
            const neg = (x) => String(x).replace("-", "−");
            return (
              <p className="muted small">
                <b>The twelfth test (Dec 21, night): a third random draw, with three rules.</b> Planned and committed before any ad was collected. Same frame, a new seed,
                any model drawn again kept off the earlier draws' model years, and 30 mid-sized unused metros, since small ones had left pages empty and the paste step needs
                pages of 4 or more ads: 2018–19 Elantra and Cherokee, 2019–20 Challenger, Silverado 1500 and Ram 1500, 2016–17 Prius, Grand Cherokee, Expedition and Tahoe,
                2018–19 F-150, F-250 and Rogue, 2017–18 Cruze and Passat, and 2015–16 Silverado 2500HD. {r.cars} ads on {t.models} models; 2 of the 30 pages had none
                within 100 miles. As deployed, the typical miss was {r.median_miss}% (90% interval {iv.median_miss[0].toFixed(1)} to {iv.median_miss[1].toFixed(1)}) and{" "}
                {r.in_range}% of asking prices fell inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). Rule one, the weighted corrections: {rc.median_miss}% against{" "}
                {rc.median_miss_previous}% with the ones before, a gain interval of {neg(rc.interval_90_gain[0])} to {rc.interval_90_gain[1]} points, so they{" "}
                {rc.refit_stays ? "stay" : "come out"}. Rule two, the range: {rr.in_range}% inside with the 5% sd and {rr.in_range_sd_07}% with 7%, so the narrower one{" "}
                {rr.narrower_stays ? "stays" : "comes out"}. Rule three, pasting 3 ads: going part way missed by {rp.median_miss}%, going all the way{" "}
                {rp.median_miss_full_pull}%, a gain of {rp.interval_90_gain[0]} to {rp.interval_90_gain[1]} points, wholly above zero; the estimate alone
                missed these ads by {t.pasted.median_miss_before}%, so pasting helps again. {rp.in_range}% fell inside the new pasted range, against{" "}
                {rp.in_range_full_pull_old_band}% for the old one around the full pull, so the new range {rp.new_range_stays ? "stays" : "comes out"}; both still hold fewer
                than 80%. All three stay. Unpicked, so it joins the pooled number
                {market.fourteenth_check ? "." : <>: {nTests} tests, {fp.ads.toLocaleString()} ads, {fp.median_miss}%, and {fp.pasted.after.toFixed(1)}% after pasting.</>}
              </p>
            );
          })()}
          {market.model_calibration?.after_eleventh && market.paste?.band_from && (() => {
            // as it stood after the twelfth test (model_calibration.after_twelfth once refit again)
            const c = market.model_calibration, fit = c.after_twelfth ?? c, base = c.after_eleventh.factors, rc = fit.leave_one_page_out.range_for_corrected_models;
            const now = c.after_twelfth ? Object.fromEntries(Object.entries(c.after_twelfth.factors).map(([k, f]) => [k, { factor: f }])) : market.model_factors;
            const nm = (k) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])}`;
            const moved = Object.keys(now).filter((k) => base[k] == null || Math.abs(now[k].factor - base[k]) >= 0.03);
            const pa = { ...market.paste, n0: c.after_twelfth?.paste?.n0 ?? market.paste.n0 }, bf = pa.band_from, pct = (x) => `${x < 0 ? "−" : "+"}${Math.abs(Math.round(x * 100))}%`;
            return (
              <p className="muted small">
                <b>The twelfth test's ads into the fit, and the pasted range from fresh estimates (Dec 21, early morning).</b> Refit as before with the twelfth test's
                ads: {moved.map((k) => (base[k] == null ? `${nm(k)} gets a correction for the first time (${signedPct(now[k].factor)})` : `${nm(k)} ${signedPct(base[k])} → ${signedPct(now[k].factor)}`)).join(", ")}.
                The sd for corrected models' ranges comes out at {Math.round(rc.factor_sd * 100)}%, and the paste step's n0 at {pa.n0} ({Math.round((3 / (3 + pa.n0)) * 100)}% of
                the way with 3 ads). The pasted range had held only 75% of the twelfth test's ads: it was fit on estimates whose make corrections had already seen the
                same ads, so it came out too narrow. It's now set from what was left after pasting on the tenth to twelfth tests' own estimates, none of which had seen
                those ads ({bf.ads} ads): {pct(pa.q10)} to {pct(pa.q90)} around the pasted number, from {pct(bf.band_before[0])} to {pct(bf.band_before[1])}.{" "}
                {market.thirteenth_check ? "The thirteenth test below checks it." : "A thirteenth test, planned before collecting, checks it, on models that have no correction of their own."}
              </p>
            );
          })()}
          {market.thirteenth_check && (() => {
            const t = market.thirteenth_check, r = t.result, iv = r.interval_90, rm = t.rule_make, rp = t.rule_paste;
            const neg = (x) => String(x).replace("-", "−");
            return (
              <p className="muted small">
                <b>The thirteenth test (Dec 21, early morning): models with no correction of their own.</b> Every model the tenth to twelfth tests drew already had a
                correction. This one drew 15 at random, weighted the same way, from the families with 60 or more 2021 listings and no correction (2019–20 F-350, 2015–16
                SRX, Verano, WRX, Leaf, Juke, CC and MKX, 2016–17 LaCrosse, 2017–18 Yaris, XTS and Silverado 3500HD, 2018–19 GS 350, ATS and Beetle), with two rules
                written down before collecting. These are rarer cars in smaller places: 14 of the 30 pages had no dealer ad within 100 miles, so only {r.cars} ads on{" "}
                {t.models} models, and the intervals are wide. The typical miss was {r.median_miss}% (90% interval {iv.median_miss[0].toFixed(1)} to{" "}
                {iv.median_miss[1].toFixed(1)}) with {r.in_range}% inside the range, and we came out low ({neg(r.bias)}% in the middle; LaCrosses asked about 28% more
                than we said on both pages). Rule one, the make corrections on models with nothing else: {rm.median_miss}% with them against {rm.median_miss_no_make}%
                without, a gain interval of {neg(rm.interval_90_gain[0])} to {rm.interval_90_gain[1]} points, so they {rm.make_stays ? "stay" : "come off"}. Rule two, the
                pasted range: {rp.in_range}% inside with the new range and {rp.in_range_twelfth}% with the twelfth's, a tie, so the new one{" "}
                {rp.new_stays ? "stays" : "comes out"}; both fall short of 80% here. Pasting 3 ads cut the miss from {t.pasted.median_miss_before}% to{" "}
                {t.pasted.median_miss}%. Drawn from part of the market, like the eighth, so it stays out of the pooled number.
              </p>
            );
          })()}
          {market.model_calibration?.after_twelfth && (market.paste?.k || market.fourteenth_check) && (() => {
            // as it stood after the thirteenth test (model_calibration.after_thirteenth once refit again)
            const c = market.model_calibration, fit = c.after_thirteenth ?? c, base = c.after_twelfth.factors, rc = fit.leave_one_page_out.range_for_corrected_models;
            const now = c.after_thirteenth ? Object.fromEntries(Object.entries(c.after_thirteenth.factors).map(([k, f]) => [k, { factor: f }])) : market.model_factors;
            const pasteThen = c.after_thirteenth?.paste ?? market.fourteenth_check?.paste_version ?? market.paste;
            const nm = (k) => `${makeName(k.split("|")[0])} ${modelName(k.split("|")[1])}`;
            const added = Object.keys(now).filter((k) => base[k] == null), moved = Object.keys(now).filter((k) => base[k] != null && Math.abs(now[k].factor - base[k]) >= 0.03);
            return (
              <p className="muted small">
                <b>The thirteenth test's ads into the fit, and a pasted range that fits the car (Dec 21, morning).</b> The thirteenth test's ads gave {added.length} models
                their first correction ({added.map((k) => `${nm(k)} ${signedPct(now[k].factor)}`).join(", ")}), most from one or two thin pages, so they're shrunk
                hard{moved.length ? `; moved 3 points or more: ${moved.map((k) => `${nm(k)} ${signedPct(base[k])} → ${signedPct(now[k].factor)}`).join(", ")}` : ""}. The sd
                for corrected models' ranges comes out at {Math.round(rc.factor_sd * 100)}% again, and the paste step's n0 at {pasteThen.n0}. And the pasted range was
                scaled to the car: {pasteThen.k} times the half-width of the car's own likely range either side of the pasted number, in place of one fixed range
                for every car. On the tenth to twelfth tests' own estimates, the fixed range held 84% of asking prices for cars with narrow ranges and 75% for wide ones;
                scaled, 79–80% in each third. The thirteenth test's ads, which weren't used to set it, held 80% scaled against 75% fixed.{" "}
                {market.fourteenth_check ? "The fourteenth test below checks all of it." : "A fourteenth test, planned before collecting, checks all of it."}
              </p>
            );
          })()}
          {market.fourteenth_check && (() => {
            const t = market.fourteenth_check, r = t.result, iv = r.interval_90, rc = t.rule_corrections, rr = t.rule_range, rp = t.rule_paste, fp = market.fresh_pooled;
            const nTests = numberWord(Object.keys(fp?.tests || {}).length);
            const neg = (x) => String(x).replace("-", "−");
            return (
              <p className="muted small">
                <b>The fourteenth test (Dec 21, morning): a fourth random draw, three rules.</b> Planned and committed before collecting, the same way as the twelfth:
                2018–19 X3, Outback, Tahoe and Sorento, 2015–16 Grand Caravan, MDX, Explorer and Fusion, 2019–20 Camry, Soul, CR-V and Optima, 2017–18 Sportage and
                Pilot, and 2016–17 Odyssey. {r.cars} ads on {t.models} models; 2 of the 30 pages had none within 100 miles. The typical miss was {r.median_miss}% (90%
                interval {iv.median_miss[0].toFixed(1)} to {iv.median_miss[1].toFixed(1)}), with {r.in_range}% inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). Rule one,
                the refit: {rc.median_miss}% against {rc.median_miss_previous}% with the corrections before, a gain interval of {neg(rc.interval_90_gain[0])} to{" "}
                {rc.interval_90_gain[1]} points, so it {rc.refit_stays ? "stays" : "comes out"}. Rule two, the range: {rr.in_range}% inside at the 5% sd and{" "}
                {rr.in_range_sd_06}% at 6%, a tie, so the 5% {rr.narrower_stays ? "stays" : "comes out"}. Rule three, the pasted range scaled to the car: {rp.in_range}%
                inside, against {rp.in_range_fixed}% for the fixed range. The fixed one was closer to 80%, so by the rule the scaled range{" "}
                {rp.scaled_stays ? "stays" : "came back out, and the site uses the fixed range again"}. Pasting itself didn't help here: going part way missed by{" "}
                {rp.median_miss}% (going all the way, {Number(rp.median_miss_full_pull).toFixed(1)}%), against {t.pasted.median_miss_before}% for the estimate alone; three of the six
                Odysseys around Naples were listed at $1,650 to $4,000, which look like down payments. Unpicked, so it joins the pooled number
                {market.fifteenth_check ? " (then ten tests, 1,718 ads, 11.5%, and 10.0% after pasting)." : <>: {nTests} tests, {fp.ads.toLocaleString()} ads, {fp.median_miss}%, and {fp.pasted.after.toFixed(1)}% after pasting.</>}
              </p>
            );
          })()}
          {market.fifteenth_check && (() => {
            const t = market.fifteenth_check, r = t.result, iv = r.interval_90, r1 = t.rule_corrections_older, r2 = t.rule_lean, r3 = t.rule_range, fp = market.fresh_pooled, af = market.age_factor;
            const nTests = numberWord(Object.keys(fp?.tests || {}).length);
            const neg = (x) => String(x).replace("-", "−");
            const pc = (x) => `${Math.abs(Math.round(x * 1000) / 10)}%`;
            return (
              <p className="muted small">
                <b>The fifteenth test (Dec 21, early morning): older cars.</b> Every earlier test priced 2015–2021 cars, but the typical car in the 2021 listings the model
                learned from was a 2013. So this one drew 15 models at random in 2008–09, 2010–11 or 2012–13 model years, planned and committed before collecting, with three
                rules for what older cars might show. Older cars are scarcer at dealers: 12 of the 30 pages had none within 100 miles, and the rest gave {r.cars} ads on{" "}
                {t.models} models (2012–13 Sienna, F-150, Silverado, Equinox, Malibu, 200 and SRX, 2010–11 Wrangler and Ram 1500, 2008–09 Civic and Camry). The typical miss
                was {r.median_miss}% (90% interval {iv.median_miss[0].toFixed(1)} to {iv.median_miss[1].toFixed(1)}), worse than on newer cars, with {r.in_range}% inside the
                range ({iv.in_range[0]}–{iv.in_range[1]}%). Rule one: the model corrections, fit on newer ads, still helped ({r1.median_miss}% with them, {r1.median_miss_no_model}
                % without, a gain interval of {neg(r1.interval_90_gain[0])} to {r1.interval_90_gain[1]} points), so they {r1.corrections_stay ? "keep" : "no longer"} applying to older model years. Rule two: our estimates
                ran {pc(r2.median_lean)} under the asking prices (90% interval {pc(r2.interval_90[1])} to {pc(r2.interval_90[0])} under), clear of zero and past the 5% line,
                so model years before {af?.before ?? 2015} got an age factor of {r2.age_factor} (+{Math.round((r2.age_factor - 1) * 100)}%). Since 2021,
                older cheap cars seem to have held up better than the Manheim index, which mostly tracks late-model wholesale prices. Rule three: with that factor,{" "}
                {r3.in_range}% landed inside the range (90% interval {r3.interval_90[0]}–{r3.interval_90[1]}%), not clearly short of 80%, so the range wasn't widened. The factor
                was fit on these {r.cars} ads, so they can't test it; {market.sixteenth_check ? "the sixteenth test, below, did" : "the next test of older cars will"}. Model years
                2014 and before 2008 got the factor too but weren't in this test. It's unpicked within its years, so it joins the pooled number
                {market.sixteenth_check ? " (then eleven tests, 1,784 ads, 11.7%, and 10.1% after pasting)." : <>: {nTests} tests, {fp.ads.toLocaleString()} ads, {fp.median_miss}%, and {fp.pasted.after.toFixed(1)}% after pasting.</>}
              </p>
            );
          })()}
          {market.sixteenth_check && (() => {
            const t = market.sixteenth_check, r = t.result, iv = r.interval_90, a1 = t.rule_age_factor, a2 = t.rule_range, fp = market.fresh_pooled, af = market.age_factor, by = t.by_years;
            const nTests = numberWord(Object.keys(fp?.tests || {}).length);
            const neg = (x) => String(x).replace("-", "−");
            const lean = (x) => `${Math.abs(x)}% ${x < 0 ? "under" : "over"}`;
            return (
              <p className="muted small">
                <b>The sixteenth test (Dec 21, morning): the age factor on fresh older cars.</b> Planned and committed before collecting: 20 more models drawn at random in
                2006–07, 2008–09, 2010–11 or 2013–14 model years, reaching past the fifteenth's years, and 40 more unused metros. {40 - t.pages} of the 40 pages had no ads within 100
                miles; the rest gave {r.cars} ads on {t.models} models (a 2007 Corvette Z06 set aside as a collector car). Without the age factor our estimates ran{" "}
                {lean(r.bias_without_age)} the asks, about what the fifteenth found; with it, {lean(r.bias)}. The typical miss was {r.median_miss}% with the factor and{" "}
                {r.median_miss_without_age}% without (90% interval of the gain {neg(a1.interval_90_gain[0])} to {a1.interval_90_gain[1]} points), so by rule one it{" "}
                {a1.age_factor_stays ? "stays" : "came out"}{a1.refit ? <>, refit on both tests' {a1.refit.ads} ads to {a1.refit.factor}</> : null}. These older cars
                scatter a lot: by window the lean without the factor ran from {lean(by["2013-14"]?.bias_without_age)} (2013–14) to {lean(by["2006-07"]?.bias_without_age)}{" "}
                (2006–07), so a single factor overshoots the newest of them and undershoots the oldest, but each window is a handful of pages. Rule two, the range: only{" "}
                {a2.in_range}% landed inside (90% interval {a2.interval_90[0]}–{a2.interval_90[1]}%), clearly short of 80%, so model years before {af?.before ?? 2015} got
                an extra sd of {Math.round((a2.extra_sd ?? 0) * 100)}% in their range, the smallest step that puts 80% of these ads inside. Both are fit on these ads
                now, so the next older-car test has to check them{market.twentyfifth_check ? " (the twenty-fifth, further down, did)" : ""}. The typical miss on older cars, {r.median_miss}% here and {market.fifteenth_check?.result.median_miss}%
                in the fifteenth, is well above the newer cars' 9–11%: an older car's price depends on its condition and history more than a listing shows. Unpicked
                within its years, so it joins the pooled number
                {market.seventeenth_check ? " (then twelve tests, 1,861 ads, 12.0%, and 10.2% after pasting)." : <>: {nTests} tests, {fp.ads.toLocaleString()} ads, {fp.median_miss}%, and {fp.pasted.after.toFixed(1)}% after pasting.</>}
              </p>
            );
          })()}
          {market.seventeenth_check && (() => {
            const t = market.seventeenth_check, r = t.result, iv = r.interval_90, c1 = t.rule_corrections_newer, c2 = t.rule_lean, c3 = t.rule_range, fp = market.fresh_pooled, by = t.by_years;
            const nTests = numberWord(Object.keys(fp?.tests || {}).length);
            const neg = (x) => String(x).replace("-", "−");
            return (
              <p className="muted small">
                <b>The seventeenth test (Dec 21, morning): cars newer than the listings.</b> The model learned from 2021 listings, so a 2023 car is priced as a 3-year-old
                car was then, moved by the index, and the new-price table stops at 2017. Planned and committed before collecting: 15 models drawn at random in 2022–23 or
                2023–24 model years, 30 more unused metros, with the same three rules as the fifteenth. {r.cars} ads on {t.models} models (two Hellcats, a Charger and a
                Durango, set aside as collector trims). The typical miss was {r.median_miss}% (90% interval {iv.median_miss[0].toFixed(1)} to {iv.median_miss[1].toFixed(1)}),
                as good as on the newer random draws, with {r.in_range}% inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). Rule one: the corrections still help a
                little ({c1.median_miss}% against {c1.median_miss_no_model}%, gain interval {neg(c1.interval_90_gain[0])} to {c1.interval_90_gain[1]}), so they keep
                applying. Rule two: estimates ran {Math.round(c2.median_lean * 1000) / 10}% over the asks (90% interval {Math.round(c2.interval_90[0] * 1000) / 10} to{" "}
                {Math.round(c2.interval_90[1] * 1000) / 10}%), clear of zero but under the 5% line, so no factor. Rule three: the range held, so it stays as it is. By
                year, 2024 cars ({by["2024"]?.cars} ads) missed {by["2024"]?.median_miss}% with {by["2024"]?.in_range}% inside, the weakest, but that's 40 ads on a few
                pages. Unpicked within its years, so it joins the pooled number: {nTests} tests, {fp.ads.toLocaleString()} ads, {fp.median_miss}%, and{" "}
                {fp.pasted.after.toFixed(1)}% after pasting.
              </p>
            );
          })()}
          {market.eighteenth_check && (() => {
            const t = market.eighteenth_check, r = t.result, u = t.rule_unknown, rb = t.rule_reborn, kn = t.known, bm = t.by_model, c = market.model_calibration;
            const fac = (k) => c.after_eighteenth?.factors?.[k] ?? market.model_factors?.[k]?.factor;
            const pc = (x) => `${x < 0 ? "−" : "+"}${Math.abs(Math.round(x))}%`;
            const lean = (k) => `${Math.abs(Math.round(bm[k]?.bias ?? 0))}% ${(bm[k]?.bias ?? 0) > 0 ? "high" : "low"}`;
            const corr = (k, name) => (fac(k) ? `${name} ${pc((fac(k) - 1) * 100)}` : null);
            return (
              <>
                <p className="muted small">
                  <b>The eighteenth test (Dec 21, morning): nameplates new or reborn since 2019.</b> Every draw so far came from the models most listed in 2021, so
                  the Ford Maverick, Hyundai Palisade, Kia K5 or Tesla Model Y never came up. The model handles them three ways: it doesn't know the model and prices it
                  from its make's other listings; it knows the name from an older, different car (the 2021+ Trailblazer is a small crossover, the 2002–09 one a
                  truck-based SUV); or it knows it from a few early listings. Planned and committed before collecting: 15 of 24 such nameplates drawn at random, 2022–24
                  model years, 30 more unused metros, with a rule to flag a group if its typical miss was at least 20% and clearly above 15%. {r.cars} ads on{" "}
                  {t.models} models. Models the listings don't have missed by {u.median_miss}% (90% interval {u.interval_90_miss[0]}–{u.interval_90_miss[1]}%), reborn
                  ones by {rb.median_miss}% ({rb.interval_90_miss[0]}–{rb.interval_90_miss[1]}%), and ones it knows by {kn.median_miss}%. Neither rule fired: the
                  misses were wide model by model, not group by group. The Maverick came out {lean("ford|maverick")}, the Palisade {lean("hyundai|palisade")}, the
                  new Trailblazer {lean("chevrolet|trailblazer")}, the Santa Cruz and K5 about 20% low, while the Model Y ({bm["tesla|model y"]?.median_miss}%), CX-50,
                  Corolla Cross, Mach-E and Telluride all missed by under 10%. Picked on purpose, so it isn't in the pooled number.
                </p>
                <p className="muted small">
                  <b>Corrections for models the listings don't know (Dec 21, morning).</b> Each model missed the same way on both of its pages, which is what a model
                  correction fixes. But corrections were keyed by the model the listings know, so a Maverick (priced as Ford "other") had nothing to key on, and a
                  Trailblazer correction would have moved the 2002–09 SUV too. Now a model the listings don't have is keyed by the name typed in, and a reborn
                  nameplate by its name and the year it came back, so the old car keeps its own. Refit as before with these ads and the fourteenth test's (the fifteenth
                  to seventeenth tests' 2006–14 and 2022–24 cars stay out: a correction covers every year of its model, and those years have their own checks):{" "}
                  {[corr("ford|maverick", "Maverick"), corr("hyundai|palisade", "Palisade"), corr("kia|k5", "K5"), corr("hyundai|santa cruz", "Santa Cruz"), corr("chevrolet|trailblazer@2021", "Trailblazer (2021 on)"), corr("tesla|model y", "Model Y")].filter(Boolean).join(", ")}.
                  The sd for corrected models' ranges came out at {Math.round((c.after_eighteenth?.leave_one_page_out ?? c.leave_one_page_out).range_for_corrected_models.factor_sd * 100)}% (set on 2015–21
                  models the listings know, as before) and the paste step's n0 at {c.after_eighteenth?.paste?.n0 ?? market.paste.n0}. These corrections were fit on
                  the ads they'd be judged on, so they're untested until fresh ads of the same models check them. The Value page now also says when a model isn't in
                  the 2021 listings at all.
                </p>
              </>
            );
          })()}
          {market.nineteenth_check && (() => {
            const t = market.nineteenth_check, r = t.result, rl = t.rule_corrections, fx = t.with_trim_fix, bm = t.by_model;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const hi = (k, f = "bias_fixed") => `${Math.abs(Math.round(bm[k]?.[f] ?? 0))}% ${(bm[k]?.[f] ?? 0) > 0 ? "high" : "low"}`;
            return (
              <p className="muted small">
                <b>The nineteenth test (Dec 21, morning): do those corrections hold up?</b> Planned and committed before collecting: all 13 models with one of the
                new corrections, each in a two-year window it wasn't fit on (2020–21, 2021–22 or 2024–25) and two more unused metros, scored against the site as the
                eighteenth test priced them, with a rule to drop the corrections if they clearly made things worse. {r.cars} ads on {t.pages} pages (four rural
                pages had none). As deployed, the site missed by {r.median_miss}%, no better than before the refit ({r.median_miss_without}%), and only {rl.cars}{" "}
                ads got a correction. That was a bug, not the corrections: when a trim was given ("Trailblazer LT"), the site joined it to the model name before
                looking up a correction keyed by name, so "trailblazer lt" found nothing, where the refit had keyed by the name alone. The rule, run as planned on
                the {rl.cars} ads that did get one, didn't fire (gain {sg(rl.interval_90_gain[0])} to {sg(rl.interval_90_gain[1])} points). Fixed now: the name as typed
                is kept for the lookup. With the fix (reported, not part of the plan; the corrections themselves are unchanged), the same ads missed by{" "}
                {fx.median_miss_fixed}% against {fx.median_miss_without}%, leaning {Math.abs(fx.bias_fixed)}% {fx.bias_fixed > 0 ? "high" : "low"}, with{" "}
                {fx.in_range_fixed}% inside the range (90% interval of the gain {sg(fx.interval_90_gain[0])} to {sg(fx.interval_90_gain[1])} points). Not every model:
                2024–25 Mavericks still came out {hi("ford|maverick")} (the correction was fit on 2022s), 2024–25 Blazers {hi("chevrolet|blazer")}, CX-50s{" "}
                {hi("mazda|cx-50")}, and 2024–25 Passports {hi("honda|passport")} with their correction, {hi("honda|passport", "bias")} with none.
              </p>
            );
          })()}
          {market.twentieth_check && (() => {
            const t = market.twentieth_check, r = t.result, ln = t.rule_lean, rg = t.rule_range, r1c = t.rule_corrections_newest, y = t.by_years;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            return (
              <p className="muted small">
                <b>The twentieth test (Dec 21, late morning): the newest cars.</b> No test had priced a 2025 car. Planned and committed before collecting, as for
                the 2022–24 test: 15 common models drawn at random, 2024–25 model years, 30 more unused metros, with rules to add a factor if our estimates leaned
                5% or more either way and to widen the range if it clearly held under 80%. {r.cars} ads on {t.pages} pages ({t.draw.length * 2 - t.pages} rural
                pages had none). Typical miss {r.median_miss}% (90% interval {r.interval_90.median_miss[0]}–{r.interval_90.median_miss[1]}%):{" "}
                {y["2024"]?.median_miss}% on 2024s, {y["2025"]?.median_miss}% on 2025s. The lean, {sg(Math.round(ln.median_lean * 1000) / 10)}% (
                {sg(Math.round(ln.interval_90[0] * 1000) / 10)} to {sg(Math.round(ln.interval_90[1] * 1000) / 10)}%), was too small for a factor, and the
                corrections kept helping a little ({r1c.median_miss}% against {r1c.median_miss_no_model}% without). But only {r.in_range}% of the asks landed
                inside the range (90% interval {rg.interval_90[0]}–{rg.interval_90[1]}%), so by the rule model years from 2024 now get a wider one
                {rg.extra_sd ? `: an extra sd of ${rg.extra_sd}, the smallest that puts 80% of these ads inside (${rg.grid?.at(-1)?.in_range}%)` : ""}. It's a
                random draw within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.model_calibration?.sets?.includes("nineteenth") && (() => {
            const c = market.model_calibration, was = c.after_eighteenth?.factors ?? {};
            const now = (k) => c.after_nineteenth?.factors?.[k] ?? market.model_factors?.[k]?.factor;
            const pc = (x) => `${x < 1 ? "−" : "+"}${Math.abs(Math.round((x - 1) * 100))}%`;
            const mv = (k, name) => (was[k] && now(k) ? `${name} ${pc(was[k])} → ${pc(now(k))}` : null);
            return (
              <p className="muted small">
                <b>The nineteenth test's ads into those corrections (Dec 21, late morning).</b> Refit as after the eighteenth, now with the nineteenth's ads
                too, for the name-keyed corrections only (the twentieth's 2024–25 common models stay out, like the seventeenth's):{" "}
                {[mv("ford|maverick", "Maverick"), mv("hyundai|palisade", "Palisade"), mv("mazda|cx50", "CX-50"), mv("chevrolet|blazer@2019", "Blazer (2019 on)"), mv("honda|passport@2019", "Passport (2019 on)"), mv("kia|seltos", "Seltos")].filter(Boolean).join(", ")}.
                The paste step's n0 came out at {c.after_nineteenth?.paste?.n0 ?? market.paste.n0}. Every stored test still scores with the fit it ran with.
              </p>
            );
          })()}
          {market.twentyfirst_check && (() => {
            const t = market.twentyfirst_check, r = t.result, ln = t.rule_lean, rg = t.rule_range, r1c = t.rule_corrections_newest, bm = t.by_model;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const hl = (k) => `${Math.abs(Math.round(bm[k]?.bias ?? 0))}% ${(bm[k]?.bias ?? 0) > 0 ? "high" : "low"}`;
            return (
              <p className="muted small">
                <b>The twenty-first test (Dec 21, late morning): the newest cars again.</b> The twentieth's wider range was set on its own ads, so a second random
                draw of 2024–25 cars checked it: the 15 common models the twentieth didn't draw, 30 more unused metros, planned and committed first, with a rule to
                refit the extra sd on both tests if this one's share inside clearly missed 80% either way. {r.cars} ads on {t.pages} pages. Typical miss{" "}
                {r.median_miss}% ({r.interval_90.median_miss[0]}–{r.interval_90.median_miss[1]}%), worse than the twentieth's: several models came out well off, the
                Tundra {hl("toyota tundra")}, the Civic {hl("honda civic")}, the Pathfinder {hl("nissan pathfinder")}. All three are new designs since 2021, which
                corrections fit on 2015–21 ads can't know; here the corrections didn't help ({r1c.median_miss}% against {r1c.median_miss_no_model}% without), though
                not clearly enough to drop them by the rule. The lean, {sg(Math.round(ln.median_lean * 1000) / 10)}% ({sg(Math.round(ln.interval_90[0] * 1000) / 10)} to{" "}
                {sg(Math.round(ln.interval_90[1] * 1000) / 10)}%), was too small for a factor. The range held {r.in_range}% (90% interval {rg.interval_90[0]}–
                {rg.interval_90[1]}%), clearly under 80%, so the extra sd was refit on both tests' {rg.ads_both} ads: {rg.extra_sd_deployed} → {rg.extra_sd}, which
                puts {rg.grid?.at(-1)?.in_range_both}% of both inside ({rg.in_range_this_test}% of this test's). A random draw within its years, so it joins the pooled
                number.
              </p>
            );
          })()}
          {market.newer?.from && market.model_calibration?.sets?.includes("2022-25 cars") && (() => {
            const c = market.model_calibration, nf = market.newer.from;
            const fac = (k) => c.after_twentyfirst?.factors?.[`${k}@${nf}+`] ?? market.model_factors?.[`${k}@${nf}+`]?.factor;
            const pc = (x) => `${x < 1 ? "−" : "+"}${Math.abs(Math.round((x - 1) * 100))}%`;
            const one = (k, name) => (fac(k) ? `${name} ${pc(fac(k))}` : null);
            return (
              <p className="muted small">
                <b>Corrections for the newest model years (Dec 21, late morning).</b> The twenty-first test showed a model's correction, fit on 2015–21 ads,
                can be wrong for a redesign since. So each of the {market.newer.keys} models the 2022–25 random draws priced (the seventeenth, twentieth and
                twenty-first tests) now has its own correction for {nf} and newer model years, fit the same way on those draws' ads only, while its older years
                keep theirs:{" "}
                {[one("toyota|tundra", "Tundra"), one("toyota|tacoma", "Tacoma"), one("honda|civic", "Civic"), one("nissan|pathfinder", "Pathfinder"), one("nissan|versa", "Versa"), one("ford|f-250", "F-250"), one("chevrolet|traverse", "Traverse")].filter(Boolean).join(", ")}.
                Fit on the ads they're judged on, they're untested until other ads check them; the Value page says when one applies.
              </p>
            );
          })()}
          {market.twentysecond_check && (() => {
            const t = market.twentysecond_check, r = t.result, r1c = t.rule_newest_corrections, rg = t.rule_range, y = t.by_years, nf = market.new_factor;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            return (
              <p className="muted small">
                <b>The twenty-second test (Dec 21, late morning): the newest-years corrections on other ads.</b> Planned and committed before collecting: 15 of
                the 40 models with one, drawn at random, each in a two-year window from 2022–25, 30 more unused metros, scored against the corrections the
                twenty-first test ran with, with a rule to drop them if they clearly made things worse and one to refit the 2024+ range if it clearly missed 80%.{" "}
                {r.cars} ads on {t.pages} pages. They held up: {r1c.median_miss}% typical miss against {r1c.median_miss_before}% before them (gain{" "}
                {sg(r1c.interval_90_gain[0])} to {r1c.interval_90_gain[1]} points), {y["2024"]?.median_miss}% against {y["2024"]?.median_miss_before}% on 2024s,
                with no real lean ({sg(Math.round(t.lean.median_lean * 1000) / 10)}%). But with them the 2024+ range was now too wide: {rg.in_range}% of 2024–25 asks
                inside (90% interval {rg.interval_90[0]}–{rg.interval_90[1]}%), so by the rule its extra sd came down {rg.extra_sd_deployed} → {rg.extra_sd} ({rg.grid?.at(-1)?.in_range}%
                inside). That was measured on models with a newest-years correction, so it applies to them; a 2024+ model without one keeps the{" "}
                {nf?.range_refit_23?.extra_sd_without_newer_before ?? nf?.extra_sd_without_newer} the twentieth and twenty-first tests set on models like it (the
                twenty-third test changed that later). Picked on purpose, so it isn't in the pooled number. Its
                ads then joined the newest-years fit, as each test's do (the fit it ran with is kept).
              </p>
            );
          })()}
          {market.twentythird_check && (() => {
            const t = market.twentythird_check, r = t.result, r1c = t.rule_main_corrections_newest_years, rg = t.rule_range, bm = t.by_model;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const hl = (k) => `${Math.abs(Math.round(bm[k]?.bias ?? 0))}% ${(bm[k]?.bias ?? 0) > 0 ? "high" : "low"}`;
            return (
              <p className="muted small">
                <b>The twenty-third test (Dec 21, morning): 2022–25 cars of models with no newest-years correction.</b> Those still got their main correction,
                fit on 2015–21 ads. Planned and committed before collecting: 15 of the 48 common models with none, each in a two-year window from 2022–25, 30
                more unused metros, with a rule to stop the main corrections at 2021 if they clearly made these years worse, and one to refit their 2024+ range.{" "}
                {r.cars} ads on {t.pages} pages. They did make it worse: {r1c.median_miss}% typical miss with them, {r1c.median_miss_without}% without (gain{" "}
                {sg(r1c.interval_90_gain[0])} to {sg(r1c.interval_90_gain[1])} points). The Malibu came out {hl("chevrolet malibu")} and the Compass{" "}
                {hl("jeep compass")} with theirs, the two models with the biggest upward corrections from older years. So by the rule a model's main correction now
                stops at 2021; its 2022 and newer years get none unless they have their own. Without them, these ads' 2024–25 asks landed{" "}
                {rg.in_range}% inside the range (90% interval {rg.interval_90[0]}–{rg.interval_90[1]}%), so the extra sd for such models came down{" "}
                {rg.extra_sd_deployed} → {rg.extra_sd}. Then its ads joined the newest-years fit, giving these 14 models their own corrections too. The earlier
                newest-years tests found the main corrections about neutral on their models (the twentieth slightly better with them, the twenty-first slightly
                worse); this one, on models with larger corrections, settled it.
              </p>
            );
          })()}
          {market.twentyfourth_check && (() => {
            const t = market.twentyfourth_check, r = t.result, rg = t.rule_range_2022_23, g = t.by_group;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            return (
              <p className="muted small">
                <b>The twenty-fourth test (Dec 21, morning): 2022–23 cars, after all that.</b> A random draw under everything above: 15 common models, 2022–23
                model years, 30 more unused metros, planned and committed first, with a rule to give these years a wider range if the share inside clearly
                missed 80%. {r.cars} ads on {t.pages} pages. Typical miss {r.median_miss}% ({r.interval_90.median_miss[0]}–{r.interval_90.median_miss[1]}%),
                with no lean ({sg(Math.round(t.lean.median_lean * 1000) / 10)}%), {r.median_miss_without}% with no model corrections at all; {g.newest_corrected?.median_miss}%
                on models with a newest-years correction and {g.not?.median_miss}% on the rest. {r.in_range}% of asks inside the range (90% interval{" "}
                {rg.interval_90[0]}–{rg.interval_90[1]}%), so the rule didn't fire. A random draw within its years, so it joins the pooled number; its ads
                joined the newest-years fit afterwards, as the others' did.
              </p>
            );
          })()}
          {market.twentyfifth_check && (() => {
            const t = market.twentyfifth_check, r = t.result, iv = r.interval_90, a1 = t.rule_age_factor, a2 = t.rule_range, a3 = t.rule_model_corrections, by = t.by_years, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            const old = t.older_tests_inside?.[String(a2.extra_sd)], now = t.older_tests_inside?.[String(a2.new_extra_sd)];
            return (
              <p className="muted small">
                <b>The twenty-fifth test (Dec 21, morning): older cars again, checking the age factor and its range.</b> Planned and committed before collecting: 25
                more models drawn at random in 2006–07, 2008–09, 2010–11 or 2013–14 model years (never a window the fifteenth or sixteenth had used for that model), 50
                more unused metros, and three rules. {50 - t.pages} of the 50 pages had no ads within 100 miles, since dealers list few cars this old; the rest gave{" "}
                {r.cars} ads on {t.models} models. Typical miss {r.median_miss}% ({iv.median_miss[0]}–{iv.median_miss[1]}%), against {r.median_miss_without_age}% without
                the age factor; our estimates ran {sg(r.bias)}% against the asks with it and {sg(r.bias_without_age)}% without. Rule one: the factor stays (90% interval
                of its gain {sg(a1.interval_90_gain[0])} to {a1.interval_90_gain[1]} points), and the lean with it ({sg(pc(a1.interval_90_lean[0]))} to{" "}
                {pc(a1.interval_90_lean[1])}%) spans zero, so it {a1.refit ? <>was refit to {a1.refit.factor}</> : <>isn't refit: {a1.factor}, fit on the fifteenth's
                and sixteenth's ads, held on new ones</>}. Rule two: with the sixteenth's {Math.round(a2.extra_sd * 100)}% extra sd, {a2.in_range}% of asks were inside
                (90% interval {a2.interval_90[0]}–{a2.interval_90[1]}%), wholly above 80%, so by the rule the extra sd {a2.new_extra_sd != null ? <>was reset to the
                smallest step that puts 80% of these ads inside, {Math.round(a2.new_extra_sd * 100)}%</> : "stays"}.
                {now && old ? <> That was set on {a2.ads} ads, and the earlier older-car tests point the other way: on the fifteenth's and sixteenth's ads, priced as
                the site stood for this test (partly fit on them), the narrower range holds {now.fifteenth.in_range}% and {now.sixteenth.in_range}%, and{" "}
                {now.all.in_range}% across all three tests' {now.all.ads} ads, against {old.all.in_range}% with the old one. The next older-car test checks it
                against all of them{market.twentysixth_check ? " (the twenty-sixth, next, did, and undid it)" : ""}.</> : null}{" "}
                Rule three: the model corrections, fit on 2015–21 ads, neither helped nor hurt on these years ({a3.median_miss_without}% without them, gain
                interval {sg(a3.interval_90_gain[0])} to {a3.interval_90_gain[1]}), so they keep applying. By window, 2006–07 cars missed{" "}
                {by["2006-07"]?.median_miss}% ({by["2006-07"]?.cars} ads) and 2010–11 cars {by["2010-11"]?.median_miss}% ({by["2010-11"]?.cars}). Pasting didn't help
                these older cars ({ps.median_miss}% after, {ps.median_miss_before}% before, on {ps.cars} ads with enough neighbors on their page). One ad was a
                private seller's listing on Autotrader, which our ad collection doesn't separate out. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.twentysixth_check && (() => {
            const t = market.twentysixth_check, r = t.result, iv = r.interval_90, a1 = t.rule_age_factor, rt = t.range_this_test, a2 = t.rule_range, mc = t.model_corrections, ps = t.pasted, bm = t.by_model, fp = market.fresh_pooled;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            const older = fp?.by_age?.find((b) => b.to === 2014);
            const lean = (x) => `${Math.abs(x)}% ${x < 0 ? "under" : "over"}`;
            return (
              <p className="muted small">
                <b>The twenty-sixth test (Dec 21, morning): older cars a fourth time, and their range set on all four tests.</b> Planned and committed before
                collecting: 25 more models drawn at random in 2006–14 model years, 50 more unused metros, and a range rule that, whatever this test showed, sets
                the older-car extra sd on all four older-car tests' ads together, so one draw can't swing it again. {50 - t.pages} of the 50 pages had no ads within
                100 miles; the rest gave {r.cars} ads on {t.models} models. This draw went the other way from the twenty-fifth: our estimates ran{" "}
                {lean(r.bias)} the asks with the age factor ({lean(r.bias_without_age)} without), the typical miss was {r.median_miss}% ({iv.median_miss[0]}–
                {iv.median_miss[1]}%), and only {rt.in_range}% of asks fell inside the narrowed range ({rt.in_range_at_018}% with the old 18%). Much of it is two
                Michigan searches: 2013–14 Cruzes ({bm["chevrolet cruze"]?.cars} ads, mostly around Owosso, asking as little as $2,300) came out{" "}
                {bm["chevrolet cruze"]?.bias}% high, and 2013–14 C-Classes near Hillsdale ({bm["mercedes-benz c-class"]?.cars}) {bm["mercedes-benz c-class"]?.bias}%
                high. Rule one: the factor's gain interval ({sg(a1.interval_90_gain[0])} to {a1.interval_90_gain[1]} points) isn't wholly below zero and the lean's
                ({sg(pc(a1.interval_90_lean[0]))} to {pc(a1.interval_90_lean[1])}%) spans zero, so it stays at {a1.factor}. Rule two: on all four tests' {a2.ads} ads,
                the smallest step that puts 80% inside is an extra sd of {Math.round(a2.extra_sd * 100)}% ({a2.grid?.at(-1)?.in_range}% inside; by test{" "}
                {a2.in_range_by_test?.fifteenth}%, {a2.in_range_by_test?.sixteenth}%, {a2.in_range_by_test?.twentyfifth}% and {a2.in_range_by_test?.twentysixth}%), so
                the twenty-fifth's narrowing, set on one test's 83 ads, is undone. The lesson for the rules themselves: a range for a group this noisy has to be set
                on every test of it, not the latest. The model corrections neither helped nor hurt ({mc.median_miss_without}% without them). Pasting 3 of the same
                search's ads helped a lot here ({ps.median_miss}% from {ps.median_miss_before}%, and {ps.median_miss_full_pull}% moving all the way to them), since
                whole searches sat off together. Four older-car tests now put a 2006–14 car's typical miss at {older?.median_miss}% over {older?.ads} ads, against
                11–12% for newer years: a listing says little about how a car that old was kept. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.twentyseventh_check && (() => {
            const t = market.twentyseventh_check, r = t.result, iv = r.interval_90, ln = t.lean, c1 = t.rule_corrections, rg = t.rule_range, by = t.by_years, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            return (
              <p className="muted small">
                <b>The twenty-seventh test (Dec 21, late morning): back to 2015–21 cars.</b> Since the fourteenth test the model corrections had been refit three
                times, the range sd for corrected models cut from 5% to 3%, and the main corrections stopped at 2021, and no random draw of 2015–21 cars, the
                years our listings know best, had checked any of it. Planned and committed before collecting: 20 models drawn at random by how common they were
                in 2021, each in a two-year window no earlier random draw had used for it, 40 more unused metros, and two rules. {40 - t.pages} of the 40 pages
                had no ads; the rest gave {r.cars + t.repeats_dropped} ads, {t.repeats_dropped} of them ads the fourth test had already priced (dropped), and five
                more seen on two neighboring searches counted once. {r.cars} ads on {t.models} models: typical miss {r.median_miss}% ({iv.median_miss[0]}–
                {iv.median_miss[1]}%), no real lean ({sg(pc(ln.median_lean))}%, interval {sg(pc(ln.interval_90[0]))} to {sg(pc(ln.interval_90[1]))}%), against{" "}
                {r.median_miss_no_model}% with no model corrections. Rule one: their gain interval, {c1.interval_90_gain[0]} to {c1.interval_90_gain[1]} points,
                lies above zero, so they stay. Rule two: {rg.in_range}% of asks inside the range (90% interval {rg.interval_90[0]}–{rg.interval_90[1]}%), a little
                under 80% but not clearly, so the range is unchanged. What's left is model by model: Journeys ran {Math.abs(bm["dodge journey"]?.bias)}% and
                Escapes {Math.abs(bm["ford escape"]?.bias)}% under the asks, Ram 1500s {Math.abs(bm["ram 1500"]?.bias)}% under, so 2017 was the weakest year
                ({by["2017"]?.median_miss}% on {by["2017"]?.cars} ads), while GMC Sierras missed by {bm["gmc sierra 1500"]?.median_miss}% and 2020–21 cars by about{" "}
                {Math.round(((by["2020"]?.median_miss ?? 0) + (by["2021"]?.median_miss ?? 0)) / 2)}%. Pasting 3 of the same search's ads took it to {ps.median_miss}%.
                Unpicked, so it joins the pooled number. Adding it showed the pooled number had counted twice the 6 ads a later test found again, and kept seven
                cars the site flags as collector cars (the tenth test's five Shelby GT350s, from before that rule, and the seventeenth's two Hellcats, which that
                test set aside); each ad now counts once there and those cars stay out, as the tests' own scripts do.
              </p>
            );
          })()}
          {market.model_calibration?.after_twentyfourth && (() => {
            const c = market.model_calibration, was = c.after_twentyfourth.factors, now = (k) => market.model_factors?.[k]?.factor, rc = c.leave_one_page_out?.range_for_corrected_models;
            const mv = (k, label) => <>{label} {was[k]?.toFixed(3)} → {now(k)?.toFixed(3)}</>;
            return (
              <p className="muted small">
                <b>The twenty-seventh test's ads into the corrections (Dec 21, late morning).</b> As each earlier 2015–21 random draw's ads did, its{" "}
                {market.twentyseventh_check?.result.cars} ads joined the model corrections: {mv("dodge|journey", "Journey")}, {mv("ford|escape", "Escape")},{" "}
                {mv("ram|1500", "Ram 1500")}, {mv("jeep|grand cherokee", "Grand Cherokee")}, {mv("buick|lacrosse", "LaCrosse")} (on its one ad), the rest within a
                few points. The range sd for corrected models came out at {Math.round((rc?.factor_sd ?? 0) * 100)}%, from 3% ({rc?.in_range}% inside, leaving one
                search page out at a time), and an ad two tests found counts once in the fit too. The fit the twenty-fifth to twenty-seventh tests ran with is kept
                as <code>model_calibration.after_twentyfourth</code>. The refit has only seen its own ads{market.twentyeighth_check ? "; the twenty-eighth test, next, checked it." : ", so the twenty-eighth test checks it."}
              </p>
            );
          })()}
          {market.twentyeighth_check && (() => {
            const t = market.twentyeighth_check, r = t.result, iv = r.interval_90, ln = t.lean, c1 = t.rule_refit, rg = t.rule_range, by = t.by_years, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            return (
              <p className="muted small">
                <b>The twenty-eighth test (Dec 21, late morning): the refit on new 2015–21 ads.</b> Planned and committed before collecting, with the refit
                already deployed: 20 more models drawn at random, each in a window no earlier random draw had used, 40 more unused metros, scored against the
                corrections the twenty-seventh ran with and against none. {40 - t.pages} of the 40 pages had no ads; {t.repeats_dropped} ads an earlier test had
                priced were dropped, and one search's three Fiestas, all on the neighboring search too, counted once. {r.cars} ads on {t.models} models: typical
                miss {r.median_miss}% ({iv.median_miss[0]}–{iv.median_miss[1]}%), lean {sg(pc(ln.median_lean))}% ({sg(pc(ln.interval_90[0]))} to{" "}
                {sg(pc(ln.interval_90[1]))}%), {r.in_range}% inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). Rule one: on the {c1.ads} ads with a correction,{" "}
                {c1.median_miss}% with the refit against {c1.median_miss_before}% with the corrections before it (gain interval {sg(c1.interval_90_gain[0])} to{" "}
                {c1.interval_90_gain[1]} points), so it stays; this draw mostly hit models the refit barely moved, and against no corrections at all the gain was{" "}
                {c1.interval_90_gain_over_none[0]} to {c1.interval_90_gain_over_none[1]} points ({c1.median_miss_without}% without). Rule two: {rg.in_range}% inside
                for corrected models (90% interval {rg.interval_90[0]}–{rg.interval_90[1]}%), not clearly under 80%, so the range sd stays at{" "}
                {Math.round(rg.range_sd * 100)}%. Off by model: Patriots {Math.abs(bm["jeep patriot"]?.bias)}% and 2017–18 Camrys{" "}
                {Math.abs(bm["toyota camry"]?.bias)}% under the asks; Wranglers, Malibus and Tacomas, whose corrections are large, came out at{" "}
                {bm["jeep wrangler"]?.median_miss}%, {bm["chevrolet malibu"]?.median_miss}% and {bm["toyota tacoma"]?.median_miss}% against{" "}
                {bm["jeep wrangler"]?.median_miss_no_model}%, {bm["chevrolet malibu"]?.median_miss_no_model}% and {bm["toyota tacoma"]?.median_miss_no_model}%
                without them. 2020–21 cars held only {by["2020"]?.in_range}% and {by["2021"]?.in_range}% inside their narrower ranges. Unpicked, so it joins the
                pooled number.
              </p>
            );
          })()}
          {market.twentyninth_check && (() => {
            const t = market.twentyninth_check, r = t.result, iv = r.interval_90, ln = t.lean, mc = t.model_corrections, rr = t.rule_recent_range, by = t.by_years, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            const lean = (m) => `${Math.abs(bm[m]?.bias)}% ${bm[m]?.bias < 0 ? "low" : "high"}`;
            return (
              <p className="muted small">
                <b>The twenty-ninth test (Dec 21, late morning): 2020–21 cars and their range.</b> The twenty-seventh and twenty-eighth tests' 2020–21 cars,
                the last model years our listings had, nearly new then, held only about 72% of their asks inside the range, against 80% for 2015–19. Planned
                and committed before collecting, with a wider range for those years in the code but unset: 20 models drawn at random among those sold in
                2020–21 that no earlier draw had priced near those years, 40 more unused metros, and one rule: if the share inside clearly fell short of 80%,
                2020–21 cars get an extra sd, set on every unpicked test's 2020–21 ads together. {40 - t.pages} of the 40 pages had no ads; three collector
                cars (a Shelby GT500, a Charger Hellcat and a Camaro ZL1) were set aside, leaving {r.cars} ads on {t.models} models. Typical miss{" "}
                {r.median_miss}% ({iv.median_miss[0]}–{iv.median_miss[1]}%), lean {sg(pc(ln.median_lean))}% ({sg(pc(ln.interval_90[0]))} to{" "}
                {pc(ln.interval_90[1])}%). Only {rr.in_range}% of asks fell inside the range (90% interval {rr.interval_90[0]}–{rr.interval_90[1]}%;{" "}
                {by["2021"]?.in_range}% for 2021s), wholly short of 80%, so by the rule 2020–21 cars now carry an extra sd of{" "}
                {Math.round((rr.extra_sd ?? 0) * 100)}%, the smallest step that puts 80% of the three tests' {rr.pooled.ads} ads of those years inside
                ({rr.grid?.at(-1)?.in_range}%; {rr.this_test_in_range}% of this test's). Reported, not ruled on: here the model corrections, fit mostly on
                older years of each model, made things worse, {mc.median_miss}% with them against {mc.median_miss_without}% without on the {mc.ads} ads they
                touch (gain interval {sg(mc.interval_90_gain[0])} to {mc.interval_90_gain[1]} points): Tundras came out {lean("toyota tundra")}, Malibus{" "}
                {lean("chevrolet malibu")} and Mustangs {lean("ford mustang")}, where no correction would have been closer, while Enclaves and Siennas were{" "}
                {Math.abs(bm["buick enclave"]?.bias)}% and {Math.abs(bm["toyota sienna"]?.bias)}% low either way. The twenty-eighth test had found the same on
                its few 2020–21 cars, the twenty-seventh the opposite, so that's for the next test to settle (the thirtieth, next, did: they stay). Pasting 3 of the same search's ads took the miss to{" "}
                {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtieth_check && (() => {
            const t = market.thirtieth_check, r = t.result, iv = r.interval_90, ln = t.lean, mc = t.rule_corrections_2020_21, rr = t.rule_recent_range, by = t.by_years, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            const low = (m) => `${Math.abs(bm[m]?.bias)}%`;
            return (
              <p className="muted small">
                <b>The thirtieth test (Dec 21, midday): do the corrections help 2020–21 cars?</b> On the twenty-ninth test's 2020–21 cars the model
                corrections had made things worse. Planned and committed before collecting: a second random draw of 20 models sold in 2020–21 that no
                earlier draw had priced near those years, 40 more unused metros, and one rule: the corrections stop at 2019 if the 90% interval of what they
                gain on this test's ads lies wholly below zero (and only then, the twenty-ninth's wider range is set again without them). {40 - t.pages} of
                the 40 pages had no ads (both Corvette pages among them); a Durango SRT Hellcat was set aside as a collector car, leaving {r.cars} ads on{" "}
                {t.models} models. Typical miss {r.median_miss}% ({iv.median_miss[0]}–{iv.median_miss[1]}%), lean {sg(pc(ln.median_lean))}% ({sg(pc(ln.interval_90[0]))} to{" "}
                {pc(ln.interval_90[1])}%), and {r.in_range}% of asks inside the range ({iv.in_range[0]}–{iv.in_range[1]}%; {by["2020"]?.in_range}% for 2020s,{" "}
                {by["2021"]?.in_range}% for 2021s), so the twenty-ninth's wider range held on new ads. The corrections helped this time, {mc.median_miss}%
                with them against {mc.median_miss_without}% without on the {mc.ads} ads they touch (gain {sg(mc.interval_90_gain[0])} to{" "}
                {mc.interval_90_gain[1]} points), so by the rule they stay; on all four tests' {mc.all_four.ads} ads of those years it's{" "}
                {mc.all_four.median_miss}% against {mc.all_four.median_miss_without}% (gain {sg(mc.all_four.interval_90_gain[0])} to{" "}
                {mc.all_four.interval_90_gain[1]} points), a small gain we can't tell from none. Reported, not ruled on: the small cars came out low, Versas{" "}
                {low("nissan versa")} (no correction of their own), Sentras {low("nissan sentra")} and Fortes {low("kia forte")}, on only 15 ads; Pilots
                would have missed {bm["honda pilot"]?.median_miss_no_model}% without their correction against {bm["honda pilot"]?.median_miss}% with it.
                Pasting 3 of the same search's ads took the miss to {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtyfirst_check && (() => {
            const t = market.thirtyfirst_check, r = t.result, iv = r.interval_90, a = t.rule_age_factor, rh = t.range_this_test, rr = t.rule_range, mc = t.model_corrections, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            return (
              <p className="muted small">
                <b>The thirty-first test (Dec 21, midday): older cars again, and their range out of sample.</b> The twenty-sixth set the older-car
                range on all four older-car tests' ads together, so no ads it wasn't set on had checked it. Planned and committed before collecting: 25 more
                older models drawn at random, each in a two-year window none of the earlier draws used, 50 towns drawn from a zip code table, and two rules:
                the age factor as before, and the range reset on all five tests only if this test's share inside clearly missed 80%. Drawing towns from a
                zip code table put many far from any dealer: {50 - t.pages} of the 50 pages had no ads, so this is the smallest older-car test, {r.cars} ads
                on {t.models} models. Typical miss {r.median_miss}% ({iv.median_miss[0]}–{iv.median_miss[1]}%), the lowest of the five older-car tests, and{" "}
                {r.in_range}% of asks inside the range ({rh.interval_90[0]}–{rh.interval_90[1]}%), so the range stays; on all five tests' {rr.ads} ads it
                holds {rr.in_range_as_deployed}%. The age factor stays too: {a.median_miss}% with it against {a.median_miss_without}% without (gain{" "}
                {sg(a.interval_90_gain[0])} to {a.interval_90_gain[1]} points), and its lean of {sg(pc(a.median_lean))}% ({sg(pc(a.interval_90_lean[0]))} to{" "}
                {pc(a.interval_90_lean[1])}%) doesn't clearly miss zero, so no refit. The model corrections helped a lot here, {mc.median_miss}% against{" "}
                {mc.median_miss_without}% without. The worst misses are single cheap cars: a $1,999 2006 SRX and a $1,990 2007 Santa Fe with 250,000 miles
                came out far above their asks, a 2007 Sportage and a 2011 CTS far below. Pasting 3 of the same search's ads took the miss to {ps.median_miss}%.
                Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtysecond_check && (() => {
            const t = market.thirtysecond_check, r = t.result, iv = r.interval_90, ln = t.lean, rr = t.rule_range_2024_25, w = rr.pooled.with_newest_correction, wo = rr.pooled.without, nc = t.newest_corrections, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            return (
              <p className="muted small">
                <b>The thirty-second test (Dec 21, early afternoon): 2024–25 cars again.</b> The range for model years from 2024 had been set on picked tests,
                and no random draw of those years had run since the twenty-first. Planned and committed before collecting: 15 more models drawn at random in
                2024–25, 30 unused towns in denser areas, and one rule: if this test's share inside clearly missed 80% either way, both of the newest years'
                extra sds are reset on all three 2024–25 draws' ads. {30 - t.pages} of the 30 pages had no ads (an MDX page and both E-Class pages, where
                only AMG models were listed); nine Corvette Z06s were set aside as collector cars, leaving {r.cars} ads on {t.models} models. Typical miss{" "}
                {r.median_miss}% ({iv.median_miss[0]}–{iv.median_miss[1]}%), lean {sg(pc(ln.median_lean))}% ({sg(pc(ln.interval_90[0]))} to{" "}
                {pc(ln.interval_90[1])}%), and {r.in_range}% of asks inside the range ({iv.in_range[0]}–{iv.in_range[1]}%): wholly above 80%, so the
                range was wider than it needed to be. By the rule, on {w.ads} ads of models with a newest-years correction the extra sd went from{" "}
                {Math.round(w.deployed * 100)}% to {Math.round((w.extra_sd ?? 0) * 100)}% ({w.grid?.at(-1)?.in_range}% still inside), and on {wo.ads} of models
                without one it stays at {Math.round((wo.extra_sd ?? 0) * 100)}% ({wo.grid?.at(-1)?.in_range}%). Reported, not ruled on: the newest-years
                corrections helped, {nc.median_miss}% against {nc.median_miss_without}% without (gain {sg(nc.interval_90_gain[0])} to {nc.interval_90_gain[1]}{" "}
                points); we priced these cars a little high overall, most of all Outbacks ({bm["subaru outback"]?.bias}% high, no newest-years correction)
                and Sonatas ({bm["hyundai sonata"]?.bias}%), while Suburbans came out {Math.abs(bm["chevrolet suburban"]?.bias)}% low. Pasting 3 of the same
                search's ads took the miss to {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtythird_check && (() => {
            const t = market.thirtythird_check, r = t.result, iv = r.interval_90, l = t.rule_lean_2024_25, rr = t.rule_range_2024_25, w = rr.pooled.with_newest_correction, wo = rr.pooled.without, nc = t.newest_corrections, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const pc = (x) => Math.round(x * 1000) / 10;
            const pct = (m) => `${Math.abs(bm[m]?.bias)}% ${bm[m]?.bias < 0 ? "low" : "high"}`;
            return (
              <p className="muted small">
                <b>The thirty-third test (Dec 21, afternoon): is the 2024–25 lean real?</b> The thirty-second found our 2024–25 estimates about 5% high,
                with no rule to act on it, and narrowed their range. Planned and committed before collecting: 15 more models drawn at random in 2024–25, 30
                more unused towns, and two rules: a factor for 2024+ if this test's lean clearly missed zero and was at least 5% either way, fit on both
                tests' ads, and the thirty-second's range rule again. {r.cars} ads on {t.models} models, every page with ads. Typical miss {r.median_miss}%
                ({iv.median_miss[0]}–{iv.median_miss[1]}%), and the lean didn't come back: {sg(pc(l.median_lean))}% ({sg(pc(l.interval_90[0]))} to{" "}
                {pc(l.interval_90[1])}%), so no factor. {r.in_range}% of asks fell inside the narrowed range ({iv.in_range[0]}–{iv.in_range[1]}%), so it stays;
                on all four 2024–25 draws it holds {w.in_range}% for models with a newest-years correction ({w.ads} ads) and {wo.in_range}% for those
                without ({wo.ads}). Reported, not ruled on: the newest-years corrections helped again, {nc.median_miss}% against {nc.median_miss_without}%
                without (gain {sg(nc.interval_90_gain[0])} to {nc.interval_90_gain[1]} points). The models without one carry the biggest misses: Escalades
                came out {pct("cadillac escalade")}, Silverado 2500HDs {pct("chevrolet silverado 2500hd")}, Legacys {pct("subaru legacy")} and X3s{" "}
                {pct("bmw x3")}. Pasting 3 of the same search's ads took the miss to {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtyfourth_check && (() => {
            const t = market.thirtyfourth_check, r = t.result, iv = r.interval_90, ru = t.rule_refit, rg = t.rule_range, bs = t.by_span, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const m = (k) => bm[k] || {};
            return (
              <p className="muted small">
                <b>The refit and the thirty-fourth test (Dec 21, afternoon).</b> The model corrections were refit with the twenty-eighth to thirtieth tests'
                2015–21 ads and the thirty-second's and thirty-third's 2024–25 ads. That gave the models the last two tests found furthest off a 2022+
                correction of their own (Escalade, Outback, Legacy, X3, Silverado 2500HD, Suburban), and the range for corrected models narrowed to an sd of
                0.01. Planned and committed before collecting: 24 models drawn at random, 12 in 2015–21 and 12 in 2022–23, 48 more unused towns, and two rules:
                the refit stays unless it clearly did worse than the corrections before it, and the narrower range widens only if it clearly held fewer than 80%.{" "}
                {r.cars} ads on {t.models} models (nine collector Challengers and Mustangs set aside). Typical miss <b>{r.median_miss}%</b> ({iv.median_miss[0]}–
                {iv.median_miss[1]}%), with no lean, against {ru.median_miss_before}% with the corrections before the refit (gain {sg(ru.interval_90_gain[0])} to{" "}
                {ru.interval_90_gain[1]} points), so the refit stays; Escalades went from {m("cadillac escalade").median_miss_before}% to{" "}
                {m("cadillac escalade").median_miss}%, Legacys from {m("subaru legacy").median_miss_before}% to {m("subaru legacy").median_miss}%. It made
                Suburbans worse ({m("chevrolet suburban").median_miss_before}% to {m("chevrolet suburban").median_miss}%) and Sonatas too. {rg.in_range}% of
                corrected models' asks fell inside the range ({rg.interval_90[0]}–{rg.interval_90[1]}%), so it stays; 2015–21 cars held{" "}
                {bs["2015-21"]?.in_range}% and 2022–23 cars {bs["2022-25"]?.in_range}%, which the next test of newer cars watches. Pasting 3 of the same
                search's ads took the miss to {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtyfifth_check && (() => {
            const t = market.thirtyfifth_check, r = t.result, iv = r.interval_90, ru = t.rule_mileage, rh = t.range_this_test, rr = t.rule_range, bs = t.by_span, bm = t.by_model, ps = t.pasted, mf = t.mileage_factor_version;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const per = (x) => Math.round((1 - Math.exp(x)) * 1000) / 10;
            const m = (k) => bm[k] || {};
            return (
              <p className="muted small">
                <b>The mileage factor and the thirty-fifth test (Dec 21, afternoon).</b> Across the earlier tests our estimates ran high on cars past about
                100,000 miles, more so on cars from before 2015, and corrections by model couldn't fix that. So estimates now come down past{" "}
                {mf.from_miles.toLocaleString()} miles: about {per(mf.per_100k_older)}% for every 100,000 miles past it on model years before {mf.before} and{" "}
                {per(mf.per_100k)}% from {mf.before} on, up to {mf.cap_miles.toLocaleString()} miles, fit on every earlier test's ads (left out one test at a
                time, it was only a small gain). Planned and committed before collecting: 12 older models and 12 from 2015–18 drawn at random, 48 more unused
                towns, and two rules: the factor stays unless it clearly did worse on ads past 100,000 miles, and the older-car range is reset on all six
                older-car tests only if this test's share inside clearly missed 80%. {r.cars} ads on {t.models} models (eight collector cars set aside: four
                ZL1 Camaros, a Corvette ZR1, two Hellcats and a Demon); eight pages of older cars had no ads. Typical miss <b>{r.median_miss}%</b> (
                {iv.median_miss[0]}–{iv.median_miss[1]}%) against {r.median_miss_without_mileage}% without the factor. On the {ru.ads} ads past 100,000 miles
                it was {ru.median_miss}% against {ru.median_miss_without}% without (gain {sg(ru.interval_90_gain[0])} to {ru.interval_90_gain[1]} points), so
                it stays, with no clear lean left. Older cars fell inside the range {rh.in_range}% of the time ({rh.interval_90[0]}–{rh.interval_90[1]}%), well
                over 80%, so the older-car range was reset on all six older-car tests' {rr.ads} ads to the narrowest that still holds 80%: older cars now get a
                narrower range (sd {rr.extra_sd?.toFixed(2)}, from {rh.deployed_extra_sd?.toFixed(2)}). Cars from before 2015 missed by {bs["2006-14"]?.median_miss}% here, 2015–18
                cars by {bs["2015-18"]?.median_miss}%, but 2015–18 cars fell inside only {bs["2015-18"]?.in_range}% of the time; F-250s ({m("ford f-250").median_miss}%)
                and Terrains ({m("gmc terrain").median_miss}%, all high) were furthest off. Pasting 3 of the same search's ads took the miss to {ps.median_miss}%.
                Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtysixth_check && (() => {
            const t = market.thirtysixth_check, r = t.result, iv = r.interval_90, ru = t.rule_refit, r2 = t.rule_range, r3 = t.rule_recent, bm = t.by_model, ps = t.pasted;
            const lop = market.model_calibration?.leave_one_page_out, rc = lop?.range_for_corrected_models, rr = lop?.recent_range;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const m = (k) => bm[k] || {};
            return (
              <p className="muted small">
                <b>The refit, rebalanced ranges, and the thirty-sixth test (Dec 21, evening).</b> The model corrections were refit with the thirty-fourth's
                ads and the thirty-fifth's 2015–18 ads. Leaving each page out of its model's correction also showed the ranges were off in opposite
                directions: the corrected-model sd of 0.01 with the extra 0.11 for 2020–21 held 77–79% of 2015–19 asks but 87.7% of 2020–21 ones. So
                the sd is now set on 2015–19 ads alone ({rc?.factor_sd?.toFixed(2)}, {rc?.in_range}% of {rc?.ads?.toLocaleString()} ads inside) and the
                2020–21 extra after it the same way, which came out at {rr?.extra_sd} ({rr?.in_range}% of {rr?.ads} ads): a little wider for 2015–19,
                narrower for 2020–21. Planned and committed before collecting: 12 models drawn at random in 2015–19 and 12 in 2020–21, 48 more unused
                towns, and three rules: the refit stays unless it clearly did worse than the corrections before it, and each band's range widens only if
                its share inside clearly fell short of 80%. {r.cars} ads on {t.models} models (a Charger Hellcat set aside). Typical miss{" "}
                <b>{r.median_miss}%</b> ({iv.median_miss[0]}–{iv.median_miss[1]}%), with no lean, against {ru.median_miss_before}% with the corrections
                before (gain {sg(ru.interval_90_gain[0])} to {ru.interval_90_gain[1]} points) and {r.median_miss_no_model}% with none, so the refit stays.{" "}
                {r.in_range}% of asks fell inside the range ({iv.in_range[0]}–{iv.in_range[1]}%), against {r.in_range_before}% with the old ranges, and
                the ranges were narrower (half-width {r.mean_half_width}% against {r.mean_half_width_before}%). 2015–19 cars held {r2.in_range}% (
                {r2.interval_90[0]}–{r2.interval_90[1]}%), more than needed, but that rule only widens; 2020–21 cars held {r3.in_range}% ({r3.interval_90[0]}–
                {r3.interval_90[1]}%) against {r3.in_range_before}% with the old extra, so both stay. Suburbans ({m("chevrolet suburban").median_miss}%,
                low) and Tacomas ({m("toyota tacoma").median_miss}%, high) were furthest off. Pasting 3 of the same search's ads took the miss to{" "}
                {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtyseventh_check && (() => {
            const t = market.thirtyseventh_check, r = t.result, iv = r.interval_90, ru = t.rule_state, bs = t.by_span, bm = t.by_model, ps = t.pasted;
            const sf = Object.entries(t.state_factors_version?.factors || {}).sort((a, b) => a[1] - b[1]);
            const lo = sf[0], hi = sf[sf.length - 1];
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const m = (k) => bm[k] || {};
            return (
              <p className="muted small">
                <b>State factors and the thirty-seventh test (Dec 21, evening).</b> On every earlier test's ads, asking prices leaned by state in a way the
                2021 listings' own state effect doesn't carry: our estimates ran low in the upper Midwest and high in North Carolina and the West. So each
                estimate now moves by a shrunk factor for its state, from {lo?.[1]} ({lo?.[0]?.toUpperCase()}) to {hi?.[1]} ({hi?.[0]?.toUpperCase()}), for the{" "}
                {sf.length} states with 3 or more search pages; left out one test at a time it was a small gain (8.9% to 8.7%, better on 20 of 28 tests).
                Planned and committed before collecting: 12 models drawn at random in 2015–21 and 12 in 2022–23, 48 more unused towns drawn from a zip
                code table so the states came out at random, and one rule: the factors stay unless they clearly did worse. {r.cars} ads on {t.models}{" "}
                models in {ru.states} states (two ZL1 Camaros and a Shelby GT350R set aside). Typical miss <b>{r.median_miss}%</b> ({iv.median_miss[0]}–
                {iv.median_miss[1]}%), the lowest of any test, against {r.median_miss_without_state}% without the state factors (gain{" "}
                {sg(ru.interval_90_gain[0])} to {ru.interval_90_gain[1]} points), so they stay; no lean, and {r.in_range}% of asks inside the range (
                {iv.in_range[0]}–{iv.in_range[1]}%). 2015–19 cars missed by {bs["2015-19"]?.median_miss}%, 2020–21 cars by {bs["2020-21"]?.median_miss}% and
                2022–23 cars by {bs["2022-25"]?.median_miss}%. Honda Pilots ({m("honda pilot").median_miss}%, high), Silverado 2500HDs (
                {m("chevrolet silverado 2500hd").median_miss}%) and Camaros ({m("chevrolet camaro").median_miss}%) were furthest off. Pasting 3 of the same
                search's ads took the miss to {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtyeighth_check && (() => {
            const t = market.thirtyeighth_check, r = t.result, iv = r.interval_90, ru = t.rule_refit, r2 = t.rule_range, st = t.state_factors, bs = t.by_span, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const m = (k) => bm[k] || {};
            return (
              <p className="muted small">
                <b>A refit and the thirty-eighth test (Dec 21, night).</b> The model corrections were refit again with the thirty-sixth's and
                thirty-seventh's ads, now with the state factors in the base, and the range for corrected models came out at an sd of {r2.range_sd}.
                Planned and committed before collecting: 24 more models drawn at random across 2015–25, 48 more unused towns, the refit staying unless it
                clearly did worse and the range widening only if it clearly held fewer than 80%. {r.cars} ads on {t.models} models. Typical miss{" "}
                <b>{r.median_miss}%</b> ({iv.median_miss[0]}–{iv.median_miss[1]}%); on corrected models' ads {ru.median_miss}% against{" "}
                {ru.median_miss_before}% with the corrections before (gain {sg(ru.interval_90_gain[0])} to {ru.interval_90_gain[1]} points), so this refit
                neither helped nor hurt measurably, and it stays. {r.in_range}% of asks fell inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). The state
                factors helped a little again ({st.median_miss}% against {st.median_miss_without}% without). 2015–19 cars missed by{" "}
                {bs["2015-19"]?.median_miss}% and 2022–25 cars by {bs["2022-25"]?.median_miss}%; Kia Fortes ({m("kia forte").median_miss}%), Legacys (
                {m("subaru legacy").median_miss}%) and X3s ({m("bmw x3").median_miss}%) were furthest off, all on small pages. Pasting 3 of the same
                search's ads took the miss to {ps.median_miss}%. Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.thirtyninth_check && (() => {
            const t = market.thirtyninth_check, r = t.result, iv = r.interval_90, mi = t.mileage, st = t.state_factors, mc = t.model_corrections, rh = t.range_this_test, rr = t.rule_range, by = t.by_years, bm = t.by_model, ps = t.pasted;
            const sg = (x) => (x < 0 ? `−${Math.abs(x)}` : `${x}`);
            const m = (k) => bm[k] || {};
            const empty = 2 * (t.draw?.length || 24) - t.pages;
            const oldest = ["2006-07", "2008-09", "2010-11"].map((k) => by[k]).filter(Boolean);
            const nOld = oldest.reduce((a, x) => a + x.cars, 0);
            return (
              <p className="muted small">
                <b>The thirty-ninth test: older cars with everything on (Dec 21, night).</b> Cars from before 2015 are the weakest group, and most of
                their ads were priced before the mileage factor, the state factors and the latest refits. Planned and committed before collecting: 24
                more older models drawn at random, each in one two-year window from 2006 to 2014, 48 more unused towns, and one rule: the older-car range
                is reset on all seven older-car tests only if this test's share inside clearly missed 80%. {r.cars} ads on {t.models} models; {empty} of
                the {2 * (t.draw?.length || 24)} pages had no ads. Typical miss <b>{r.median_miss}%</b> ({iv.median_miss[0]}–{iv.median_miss[1]}%), against{" "}
                {r.median_miss_without_mileage}% without the mileage factor, and {r.in_range}% of asks inside the range ({iv.in_range[0]}–{iv.in_range[1]}%),
                so the range stays ({rr.in_range_as_deployed}% of all seven tests' {rr.ads} older ads inside as it stands). On the {mi.ads} ads past 100,000
                miles the factor helped again ({mi.median_miss}% against {mi.median_miss_without}%), but estimates still ran high there (by about{" "}
                {Math.round(mi.median_lean * 100)}% at the median), and on these ads overall by {r.bias}%. The state factors ({st.median_miss}% against{" "}
                {st.median_miss_without}% without) and the model corrections ({mc.median_miss}% against {mc.median_miss_without}%) made no clear difference.
                2013–14 cars missed by {by["2013-14"]?.median_miss}% on {by["2013-14"]?.cars} ads; the {nOld} ads from 2006–11 missed by {Math.round(Math.min(...oldest.map((x) => x.median_miss)))}–{Math.round(Math.max(...oldest.map((x) => x.median_miss)))}% by window. 2006–07
                F-250s ({m("ford f-250").median_miss}% high, one page), Ram 3500s ({m("ram 3500").median_miss}%) and Sierra 1500s (
                {m("gmc sierra 1500").median_miss}%, high) were furthest off. Pasting 3 of the same search's ads took the miss to {ps.median_miss}% (
                {ps.median_miss_before}% before, on the {ps.cars} ads with 3 others). Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.fortieth_check && (() => {
            const t = market.fortieth_check, r = t.result, iv = r.interval_90, ln = t.lean, st = t.state_factors, rc = t.refit_check, bs = t.by_span, by = t.by_years, bm = t.by_model, ps = t.pasted, g = market.fresh_pooled?.goal;
            const m = (k) => bm[k] || {};
            const empty = 2 * (t.draw?.length || 24) - t.pages;
            return (
              <p className="muted small">
                <b>The fortieth test: the site as it stands, and the 9% goal (Dec 21, night).</b> A plain check with nothing new on the site, planned and
                committed before collecting: 24 more models drawn at random, 12 in 2015–19 and 12 in 2022–25, 48 more unused towns, no rule that changes
                anything, and one judgment written down first: pooled with the thirty-seventh's and thirty-eighth's 2015–25 ads, each priced as the site
                stood for it, the goal of a 9% typical miss counts as met at 9.0% or less, and as clearly met only if the whole 90% interval is. {r.cars}{" "}
                ads on {t.models} models ({t.collector_set_aside} Corvette Z06s set aside); {empty} of the {2 * (t.draw?.length || 24)} pages had no ads.
                Typical miss <b>{r.median_miss}%</b> ({iv.median_miss[0]}–{iv.median_miss[1]}%), against {r.median_miss_no_model}% without the model
                corrections, and {r.in_range}% of asks inside the range ({iv.in_range[0]}–{iv.in_range[1]}%). This time our estimates ran high, by{" "}
                {Math.round(ln.median_lean * 1000) / 10}% at the median ({Math.round(ln.interval_90[0] * 1000) / 10}% to{" "}
                {Math.round(ln.interval_90[1] * 1000) / 10}%), and the state factors didn't help ({st.median_miss}% against {st.median_miss_without}% without).
                2022–25 cars missed by {bs["2022-25"]?.median_miss}% with {bs["2022-25"]?.in_range}% inside; 2015–19 cars by {bs["2015-19"]?.median_miss}% with
                only {bs["2015-19"]?.in_range}% inside, the shortfall mostly in 2015–16 cars: nine 2015–16 Elantras listed near Penhook, VA at $5,000–6,000 (Elantras{" "}
                {m("hyundai elantra").median_miss}% high overall), 2015–16 Sierra 2500HDs past 200,000 miles ({m("gmc sierra 2500hd").median_miss}% for the model, high) and
                Tacomas ({m("toyota tacoma").median_miss}%). The thirty-eighth's refit again made no clear difference ({rc.median_miss}% against{" "}
                {rc.median_miss_before}% before it). Pasting 3 of the same search's ads took the miss to {ps.median_miss}%.
                {g ? <> The goal: on the three tests' {g.ads.toLocaleString()} ads the typical miss is <b>{g.median_miss.toFixed(1)}%</b> ({g.interval_90[0]}–{g.interval_90[1]}%), so it is met, just, but not clearly: the interval runs past 9%.</> : null}{" "}
                Unpicked within its years, so it joins the pooled number.
              </p>
            );
          })()}
          {market.collector_check && (() => {
            const cc = market.collector_check;
            const lean = (b) => (b > 0 ? `${Math.round(b)}% high` : `${Math.abs(Math.round(b))}% low`);
            const cay = cc.test.worst_not_flagged?.find((w) => w.page.includes("cayman"));
            const mx5 = cc.test.worst_not_flagged?.find((w) => w.page.includes("mx-5"));
            return (
              <>
                <p className="muted small">
                  <b>Collector and exotic cars.</b> Every test above used everyday cars. A spot check outside them found the model far too low for some: 2015 Porsche 911s on
                  Cars.com asked $75k–$162k when we said $44k–$60k. So we priced {cc.dev.flagged.ads + cc.dev.not_flagged.ads} Cars.com ads for sports, exotic and luxury
                  cars. Everyday sports cars (Mustang, Challenger, M3, MX-5, most Camaros and Corvettes) did about as well as the main test, a typical miss of{" "}
                  {cc.dev.not_flagged.mape_med}%. Exotics, the 911 and GT-R, and track trims like the ZL1 came out {lean(cc.dev.flagged.bias_pct)}. No single correction fit
                  them: priced with a shared exotic factor taken from the other models, a 458 Italia would still be 39% low and a California T (16% low before) 107% high. So
                  the app doesn't try. It flags these cars, says the
                  figure isn't reliable, shows no deal labels and points to today's ads. We wrote the flag rule down first, then tested it on{" "}
                  {cc.test.flagged.ads + cc.test.not_flagged.ads} Autotrader ads for other model years:
                </p>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Autotrader ads</th>
                      <th>Ads</th>
                      <th>Typical miss</th>
                      <th>Lean</th>
                      <th>Inside the likely range</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["Flagged", cc.test.flagged],
                      ["Not flagged", cc.test.not_flagged],
                    ].map(([label, r]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td>{r.ads}</td>
                        <td>{Math.round(r.mape_med)}%</td>
                        <td>{lean(r.bias_pct)}</td>
                        <td>{Math.round(r.in_range)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="muted small">
                  These numbers are for the rule as it stood before the test. Two changes came after it, so the table doesn't speak for them: we added the Cayman and Boxster
                  because the rule missed them{cay ? ` (2015 Caymans came out ${lean(cay.bias_pct)} with no flag)` : ""}, which hasn't been checked on fresh ads; and we dropped
                  "Turbo S" from the trim list, which only ever matched 911s in both samples but would have flagged a Cayenne Turbo S. Passing the flag doesn't make a price
                  reliable either: unflagged sports cars had only {Math.round(cc.test.not_flagged.in_range)}% inside a range meant to hold 80%
                  {mx5 ? `, and the 2018 MX-5 came out ${lean(mx5.bias_pct)}` : ""}. Where we saw at least three ads for a flagged car's model year (or trim), the Value page
                  shows what they asked, in a separate box marked as listings, not a valuation.
                </p>
              </>
            );
          })()}
          <p className="muted small">
            So the estimate is what a dealer would typically ask, not what a car finally sells for. Makes outside these groups (Porsche, Land Rover, exotics) get the index move
            only.
            {market.seller &&
              ` For sellers, Edmunds' clean-condition values for ${market.seller.rows} of these model years put a private sale at a median ${Math.round(market.seller.private * 100)}% of dealer retail (${Math.round(market.seller.private_range[0] * 100)}–${Math.round(market.seller.private_range[1] * 100)}%) and a trade-in offer at ${Math.round(market.seller.trade_in * 100)}% (${Math.round(market.seller.trade_in_range[0] * 100)}–${Math.round(market.seller.trade_in_range[1] * 100)}%), and the Value page shows both.`}
          </p>
        </details>
      )}

      <div className="panel">
        <Kicker>The model</Kicker>
        <h3 className="h3">A better model than our report's</h3>
        <p>
          For this site we retrained the price model. The biggest gain came from the loss function: Craigslist prices include typos and placeholder prices (a 2013 Volvo listed at $144,832, the
          same number as its mileage). With the usual squared-error loss, a few of those pull the trees a long way. A Huber loss on log price treats big errors linearly, so bad listings
          matter less. LightGBM also runs fast enough to export to the browser, and automated tests check the browser's predictions against Python's on every deploy.
        </p>
        <p>
          The next gain came from telling the model what each car cost new. Our listings know almost nothing about expensive rare cars: a 2017 Acura NSX listed at $122,000 was valued at about
          $31,000, because the model only knew "Acura" and a handful of NSX listings. We matched 68% of listings to a base MSRP (Car Features and MSRP dataset) and added a second model that
          predicts how much of that price a car keeps. That ratio carries over to cars we have few or no listings of. The same NSX is now valued at about $98,000.
        </p>
        <p>
          The latest version (v3.1) also tells the main model each car's family: the first one or two words of its model name ("camry", "silverado 1500"). Craigslist has thousands of
          spellings of trims, many with only a few listings, and the family lets a rare one borrow from its common siblings. With a gentler Huber loss and smaller learning steps, that cut the
          typical miss from $2,599 to $2,550 and the median error from 12.2% to 11.8%. The new-price model skips the family on purpose: it also prices makes it has never seen, and there it was
          better without it.
        </p>
        <p>
          Then a reviewer caught something we'd missed: Craigslist sellers repost the same car. About 12% of our test cars had a listing with the same make, model, year and exact
          mileage in the training data, and the model scored those far better (7.5% median error vs. 12.5%), because it had in effect seen the car. Every model we compared,
          including our report's, was scored this way. Since v3.2 we drop the 7,633 training rows that repost a test or validation car, and the 549 validation rows that repost a
          test car, so the v3.2 numbers below are on cars that appear in no listing the model trained or was tuned on. It's the honest version of the same model: $2,702 typical miss and 12.5% median error instead of $2,550 and 11.8%. The other
          rows still include reposts, so compare them with each other, not with v3.2.
        </p>
        <p>
          Then a screenshot showed our Shop calling a 2020 Silverado at $741 a great deal. Some Craigslist ads list a monthly payment or a deposit instead of a price, and they were in
          the training data too, pulling estimates down and stretching the price ranges. v3.3 screens every split with a quick model (out-of-fold for training rows) and drops prices under
          45% of what similar cars ask, or under $1,000 for a car worth $3,000+: 5,038 training, 533 validation and 656 test rows. On the same 20,957 test cars as above, the median error
          improved from 12.5% to 12.3% and the typical miss stayed about the same ($2,709); R² fell from 0.831 to 0.819 because the fake prices left in that test set now sit even further
          from the estimates. On the 20,301 test cars that passed the price screen, it's $2,402 typical miss, 11.8% median error and R² 0.875. The ranges got tighter (a great deal now starts
          closer to the estimate) and still hold 78–82% of real prices in nearly every group. The screen can't tell every payment from a genuinely cheap car: of the 656 test ads it
          removed, 469 asked under $2,000 for a car it put much higher, but 95 asked $3,000 or more, and some of those (a 2000 Wrangler with 193k miles at $2,995) are probably real.
          That's why the all-ads score stays in the table.
        </p>
        {sp && (
          <p className="muted small">
            On test cars that cost $80k+ new ({sp.new_80k.model.rows} cars), the median error is {pct(sp.new_80k.model.mape_med)} (v2's was 19%, measured the older way). With the make and model hidden from the
            model, as for an exotic it has never seen, it's {pct(sp.new_80k.hidden.mape_med)}.
            {un && ` On ${un.rows.toLocaleString()} real listings of ${un.makes} makes the model never trained on (Maserati, Bentley, Saab, Scion, Hummer...), the median error is ${pct(un.mape_med)}.`}
            {meta?.brand_offsets &&
              ` Most of that error is brand: Maseratis lose value faster than their new price suggests, Hummers slower. So for these makes, and for the Ferrari and Aston Martin listings we have, we measured each brand's typical gap and correct for it. Checked on held-out halves of each brand's listings, that cut the median error from ${pct(meta.brand_offsets.check.mape_med_before)} to ${pct(meta.brand_offsets.check.mape_med_after)}. Supercar makes with no listings (Lamborghini, McLaren, Bugatti) use the Ferrari and Aston Martin average, which we have no listings to check, so treat those as the roughest estimates on the site.`}
          </p>
        )}
        <p className="muted small">
          Each block below compares models on the same test cars. Lower MAE and RMSE are better; higher R² is better. Within each block, newer models mostly have lower error; the exception is v3.3 on all test ads, where MAE, RMSE and R² are slightly worse than v3.2's for the reason above. XGBoost,
          which trains on dollars rather than log price, still has a slightly higher R² on its own split. Giving rare models more weight from the second model cost a little overall
          (MAE $2,593 → $2,599 on the app test set) and helped expensive cars more (MAE $8,340 → $7,771 on the $80k+ ones), so we kept it. v3.1's gentler loss trades a little squared error
          (RMSE) on one split for a lower typical error on all three.
        </p>
        {COMPARE.map((b) => (
          <div key={b.split} className="cmp">
            <div className="label">{b.split}</div>
            <table className="table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>R²</th>
                  <th>RMSE</th>
                  <th>MAE</th>
                  <th>Median % error</th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map(([name, r2, rmse, mae, med, ours]) => (
                  <tr key={name} className={ours ? "ours" : ""}>
                    <td>{name}</td>
                    <td>{Number(r2).toFixed(3)}</td>
                    <td>{money(rmse)}</td>
                    <td>{money(mae)}</td>
                    <td>{med}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {imp.length > 0 && (
          <>
            <Kicker>What the model leans on (share of split gain)</Kicker>
            <ul className="factors imp">
              {imp.map(([k, v]) => (
                <li key={k}>
                  <span className="f-name">{PRETTY[k] || k}</span>
                  <span className="f-bar plain">
                    <span className="bar up" style={{ width: `${(v / maxImp) * 100}%` }} />
                  </span>
                  <span className="f-val">{v.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="panel">
        <Kicker>Limits</Kicker>
        <ul className="plain-list">
          <li>Prices are 2021 Craigslist <i>asking</i> prices, from the used-car shortage when prices ran high. Valuations of your car are moved to today's market with the Manheim Used Vehicle Value Index (Cox Automotive): about 216.6 in April–May 2021 and 207.0 in November 2026, so −4.4%, then by the brand and body-type factors from the check above. That check covers popular models in one region; a single model's market can still sit well off its group. The 4,810 listings keep their 2021 prices and are rated against 2021 values.</li>
          <li>The data has no accident-history field, so crash history reaches the estimate only through title status and condition.</li>
          <li>Photo guesses are zero-shot: the vision model was never trained on our data, and it can't read the model year, trim or condition. On 60 Wikimedia photos of the cars in our list, with the smaller model builds the site now uses (Dec 22), its top guess was right 53% to 55% of the time, the right model was in its top five 85% to 87% of the time, and it named the right make 90% to 93% of the time, depending on whether your browser runs it on the graphics chip; most misses were a sibling model of the same make (M-Class vs. GLE, A5 vs. S5). Asking it about "a photo of a Camry car" rather than "a photo of a Camry" helped a little on every measure. Your own photos will likely do a bit worse, so always check the guess.</li>
          <li>On 47 Wikipedia photos of the 50 exotic and performance models added to photo ID, the top guess was right 81% of the time, the right model was in the top five 98% of the time, and the make was right 98% of the time. Misses were mostly siblings (Aston Martins read as a DB9, a Cayman as a Boxster).</li>
          <li>Rare and exotic estimates are rough. Brands differ in how they hold value (Maseratis drop faster than Bentleys), and some collectible exotics hold or gain value, which a model trained on ordinary depreciation can't know. For exotics, the Porsche 911, Cayman and Boxster, the GT-R and track trims, the app says outright that its figure isn't reliable (see the check above). Prices when new are base MSRPs without options, which can add a lot on exotics; enter the real sticker price if you know it.</li>
          <li>The 4,810 listings are real held-out test listings from 2021. We left out 190 more whose price looked like it couldn't be the asking price for that car (under 45% of our estimate, or under $1,000 for a car we'd put at $3,000+), most likely monthly payments or deposits. Their photos show a similar car from Wikimedia Commons, not the car that was for sale.</li>
          <li>Each model was tested on one random split. A different split or a newer market would change the numbers.</li>
        </ul>
      </div>

      <div className="panel">
        <Kicker>Team & sources</Kicker>
        <p>
          <b>Alfred Tolstrup</b>, <b>Nathan Tran</b> and <b>Peter Carter</b>, CSC 422 (Automated Learning and Data Analysis), Fall 2026. Alfred did the first data analysis and built the XGBoost model; Peter found the
          Craigslist data, preprocessed it and trained the CatBoost models; Nathan built Autoestima and this site, including the retrained LightGBM model.
        </p>
        <ul className="plain-list small">
          <li>Data: Craigslist used-car listings, April–May 2021 (A. Reese, Kaggle; Zenodo copy doi:10.5281/zenodo.10457828).</li>
          <li>Prices when new: "Car Features and MSRP" (Cooper Union, Kaggle), base MSRPs for 2001–2017 models.</li>
          <li>Fuel economy: EPA ratings from the same dataset for 2001–2017, plus EPA's fueleconomy.gov vehicle file for 2018 and for Jeep, MINI and Ram trucks after 2010; median across trims. Newer cars use their model's latest rating, and the page says which year.</li>
          <li>Models: LightGBM, CatBoost, XGBoost; SHAP (Lundberg & Lee, 2017); SigLIP (Zhai et al., 2023) via transformers.js.</li>
          <li>Photos: Wikipedia and Wikimedia Commons contributors.</li>
        </ul>
        <div className="row gap wrap">
          <Link to="/value" className="btn btn-red">
            Value a car →
          </Link>
          <a className="btn btn-line" href="https://github.com/nathan-tran2/autoestima" target="_blank" rel="noreferrer">
            Code on GitHub
          </a>
        </div>
      </div>
    </div>
  );
}
