// Estimate, likely range, explanation and value curve for one car. Runs inside a Web Worker.
import { DEFAULT_MILES_PER_YEAR, buildRow, currentYear, dealTier, nonIncreasing } from "./features.js";
import { expectedValue, predict, prepareModel, shap } from "./gbm.js";

const PRETTY = {
  manufacturer: "Make", model: "Model", condition: "Condition", fuel: "Fuel", title_status: "Title status",
  transmission: "Transmission", drive: "Drive", type: "Body type", paint_color: "Color", state: "State",
  age: "Age", odometer: "Mileage", miles_per_year: "Miles per year", cylinders: "Cylinders",
};

export class Estimator {
  constructor(rawModel, meta) {
    this.model = prepareModel(rawModel);
    this.meta = meta;
    this.base = expectedValue(this.model);
  }

  band(logPred) {
    const i = this.meta.band_edges.filter((e) => logPred > e).length;
    return this.meta.error_bands[i];
  }

  predictRow(row) {
    return Math.expm1(predict(this.model, row));
  }

  estimate(inputs, yearsAhead = 5) {
    const row = buildRow(inputs, this.meta);
    const logPred = predict(this.model, row);
    const band = this.band(logPred);
    const value = Math.expm1(logPred);
    const result = {
      estimate: Math.round(value),
      low: Math.round(Math.expm1(logPred + band.q10)),
      high: Math.round(Math.expm1(logPred + band.q90)),
      row: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number.isNaN(v) ? null : v])),
      factors: this.factors(row),
      curve: this.valueCurve(inputs, row, yearsAhead),
      model_version: this.meta.version,
      notes: [
        "Prices come from 2021 Craigslist listings, so treat this as a relative estimate rather than today's exact market price.",
        "The range covers 80% of real prices for similar cars in our validation data.",
      ],
    };
    if (row.model === "other") result.notes.push("This model was rare in the data, so it was estimated with the other rare models of this make.");
    if (inputs.asking_price) result.deal = dealTier(Number(inputs.asking_price), value);
    return result;
  }

  // SHAP values (exact TreeSHAP). The model predicts log price, so exp(shap) - 1 is a % effect.
  factors(row, top = 6) {
    const s = shap(this.model, row);
    const items = [];
    this.model.features.forEach((f, i) => {
      if (Math.abs(s[i]) < 1e-4) return;
      const v = row[f];
      let shown;
      if (f === "odometer") shown = `${Math.round(v).toLocaleString()} mi`;
      else if (f === "miles_per_year") shown = `${Math.round(v).toLocaleString()} mi/yr`;
      else if (f === "age") shown = `${Math.round(v)} years`;
      else if (typeof v === "number" && Number.isNaN(v)) shown = "unknown";
      else if (f === "cylinders") shown = String(Math.round(v));
      else shown = String(v);
      items.push({ feature: f, label: PRETTY[f] || f, value: shown, shap: s[i], pct_effect: Math.round((Math.exp(s[i]) - 1) * 1000) / 10 });
    });
    items.sort((a, b) => Math.abs(b.shap) - Math.abs(a.shap));
    return [{ baseline: Math.round(Math.expm1(this.base)) }, ...items.slice(0, top)];
  }

  // Value from new to `yearsAhead` years from now. Past mileage scales back linearly; future
  // mileage adds the owner's own miles per year (or the model's typical rate if the car is new).
  valueCurve(inputs, row, yearsAhead = 5) {
    const now = currentYear();
    const year = Number(inputs.year);
    const ageNow = row.age;
    const odoNow = row.odometer;
    let mpy = ageNow >= 1 ? odoNow / ageNow : null;
    if (!mpy) mpy = (this.meta.defaults[`${row.manufacturer}|${row.model}`] || {}).mpy || DEFAULT_MILES_PER_YEAR;
    const futureMpy = inputs.miles_per_year_future ? Number(inputs.miles_per_year_future) : mpy;
    const points = [];
    for (let age = 0; age <= ageNow + yearsAhead; age++) {
      let odo = age <= ageNow ? (ageNow ? odoNow * (age / ageNow) : odoNow) : odoNow + futureMpy * (age - ageNow);
      odo = Math.min(odo, 400000);
      const r = { ...row, age, odometer: odo, miles_per_year: Math.min(odo / Math.max(age, 1), 50000) };
      points.push({ calendar_year: year + age, age, odometer: Math.round(odo), raw: this.predictRow(r) });
    }
    const raw = points.map((p) => p.raw);
    const i = ageNow;
    const nowV = raw[i];
    const past = [...nonIncreasing(raw.slice(0, i + 1)).slice(0, -1).map((v) => Math.max(v, nowV)), nowV];
    const future = nonIncreasing(raw.slice(i)).slice(1).map((v) => Math.min(v, nowV));
    const smooth = [...past, ...future];
    return points.map((p, k) => ({
      calendar_year: p.calendar_year,
      age: p.age,
      odometer: p.odometer,
      value: Math.round(smooth[k]),
      raw_value: Math.round(p.raw),
      kind: p.calendar_year < now ? "past" : p.calendar_year === now ? "now" : "future",
    }));
  }
}
