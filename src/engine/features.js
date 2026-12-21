// Turns form inputs into one model row. Ported from the old FastAPI backend (features.py, main.py)
// so the browser builds exactly the same features the model was trained on.

export const CONDITIONS = ["new", "like new", "excellent", "good", "fair", "salvage", "unknown"];
export const TITLE_STATUSES = ["clean", "rebuilt", "salvage", "lien", "missing", "parts only", "unknown"];
export const ACCIDENT_HINTS = {
  unknown: "Not sure: our data has no accident records, so the estimate goes by title and condition. A clean title doesn't prove a car was never in an accident; a vehicle history report can tell you more.",
  none: "No reported accidents: keep the title clean and pick the condition that fits.",
  minor: "Minor, repaired damage: the title is usually still clean; condition is usually good or fair.",
  major: "Major or frame damage: these cars usually carry a rebuilt or salvage title.",
};
export const DEFAULT_MILES_PER_YEAR = 12000;
export const currentYear = () => new Date().getFullYear();

export function normalizeText(v) {
  if (v == null) return "unknown";
  const s = String(v).toLowerCase().replace(/[^a-z0-9\- ]/g, " ").replace(/\s+/g, " ").trim();
  return s || "unknown";
}

// Map what the user picked onto a model name the price model knows. Craigslist names are messy
// ("silverado 1500 crew cab lt"): exact match, then the most common known name that starts with
// the typed text, then the longest known name the typed text starts with, then "other".
export function matchModel(make, model, meta) {
  const known = meta.models_by_make[make] || {};
  if (model in known) return model;
  let best = null;
  for (const [m, n] of Object.entries(known)) if (m.startsWith(model + " ") && (!best || n > best[0])) best = [n, m];
  if (best) return best[1];
  let pre = null;
  for (const [m, n] of Object.entries(known)) {
    if (m === "other" || m === "unknown") continue;
    if (model.startsWith(m + " ") && (!pre || m.length > pre[0] || (m.length === pre[0] && n > pre[1]))) pre = [m.length, n, m];
  }
  return pre ? pre[2] : "other";
}

// Year/Make/Model/Trim picks -> the Craigslist spelling. "Camry" + "TRD" -> "camry trd";
// grouped families use the trim as the model ("3 Series" + "330i" -> "330i").
export function withTrim(d, meta) {
  const out = { ...d };
  let make = String(d.manufacturer || "").toLowerCase();
  let model = String(d.model || "").trim();
  if (make === "land rover" || make === "rover") {
    make = "rover";
    const low = model.toLowerCase();
    model = low.startsWith("range rover ") ? low.slice(12) : low;
  }
  const known = meta.models_by_make[make] || {};
  const trim = String(d.trim || "").trim();
  if (trim && !model.toLowerCase().includes(trim.toLowerCase())) {
    const combo = `${model} ${trim}`.toLowerCase();
    if (combo in known || !(trim.toLowerCase() in known)) {
      // keep the name as typed, before the trim, for corrections keyed by name (a "Maverick" with trim
      // XLT is still keyed "ford|maverick", as the refit keys it)
      out.baseModel = d.baseModel ?? model;
      model = `${model} ${trim}`;
    } else model = trim;
  }
  out.manufacturer = make;
  out.model = model;
  return out;
}

// Price when new: what the person typed (optional field), else our MSRP table (2001-2017 base prices).
export function newPriceFor(inputs, newPrices) {
  const typed = Number(String(inputs.msrp ?? "").replace(/[^0-9.]/g, ""));
  if (typed > 1000) return { price: typed, gap: 0, year: Number(inputs.year), source: "you" };
  if (!newPrices) return null;
  const hit = newPrices.lookup(normalizeText(inputs.manufacturer), normalizeText(inputs.model), Number(inputs.year));
  return hit && { ...hit, source: "data" };
}

export function buildRow(inputs, meta, asOf = currentYear(), newPrices = null) {
  const make = normalizeText(inputs.manufacturer);
  // a make we have no listings of (Lamborghini...) gets model "unknown", as in the held-out test of that case
  const model = meta.manufacturers.includes(make) ? matchModel(make, normalizeText(inputs.model), meta) : "unknown";
  const np = newPriceFor(inputs, newPrices);
  const defaults = meta.defaults[`${make}|${model}`] || meta.defaults[make] || {};
  const year = Number(inputs.year);
  const age = Math.max(asOf - year, 0);
  const odometer = Number(inputs.odometer);
  const mpy = odometer / Math.max(age, 1);
  const pick = (col, fallback = "unknown") => {
    const v = inputs[col];
    if (v == null || v === "" || v === "unknown") return defaults[col] ?? fallback;
    return col === "type" ? String(v) : normalizeText(v);
  };
  let cyl = inputs.cylinders;
  if (cyl == null || cyl === "") cyl = defaults.cylinders;
  if (pick("fuel") === "electric") cyl = null; // some EV listings carry made-up cylinder counts
  return {
    manufacturer: make,
    model,
    condition: pick("condition"),
    fuel: pick("fuel"),
    title_status: pick("title_status", "clean"),
    transmission: pick("transmission"),
    drive: pick("drive"),
    type: pick("type"),
    paint_color: pick("paint_color"),
    state: String(inputs.state || "unknown").toLowerCase(),
    age,
    odometer,
    // the training data leaves this blank above 50,000 miles a year (all 307 such rows), so do the same
    miles_per_year: mpy > 50000 ? NaN : mpy,
    cylinders: cyl == null || cyl === "" ? NaN : Number(cyl),
    log_msrp: np ? Math.log(np.price) : NaN,
    msrp_gap: np ? np.gap : NaN,
    // model family: "toyota|camry", "toyota|camry le" (helps rare trims borrow from their family)
    model1: `${make}|${model.split(" ")[0]}`,
    model2: `${make}|${model.split(" ").slice(0, 2).join(" ")}`,
  };
}

// Deal grade: where a price sits among real prices of similar cars. The percentile of
// log(price / estimate) in the model's validation errors for cars like this one (quantiles exported
// by model/train.py as meta.spread), so a price inside the likely range is never called a steal or
// overpriced. The likely range is the 10th-90th percentile.
export const SPREAD_QS = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95];
// typical mid-price spread, used only when a caller has none
export const DEFAULT_SPREAD = [-0.33, -0.25, -0.12, 0, 0.1, 0.2, 0.27];
// [upper percentile, tier, label]
export const TIERS = [
  [0.05, "S", "Great deal"],
  [0.1, "A", "Great deal"],
  [0.25, "B", "Good deal"],
  [0.75, "C", "Typical price"],
  [0.9, "D", "High price"],
  [Infinity, "F", "Overpriced"],
];

// piecewise-linear percentile of r among the quantiles qv (at SPREAD_QS); 0 below, 1 above
export function percentileOf(r, qv = DEFAULT_SPREAD) {
  if (r <= qv[0]) return r < qv[0] ? 0 : SPREAD_QS[0];
  for (let i = 1; i < qv.length; i++) {
    if (r <= qv[i]) return SPREAD_QS[i - 1] + ((SPREAD_QS[i] - SPREAD_QS[i - 1]) * (r - qv[i - 1])) / (qv[i] - qv[i - 1] || 1);
  }
  return 1;
}

// outer: the percentiles of the likely range shown with the estimate (10th-90th, or 5th-95th for
// makes we have no listings of). Great deal and overpriced start outside it, so they always agree.
export function dealTier(price, estimate, qv = DEFAULT_SPREAD, outer = [0.1, 0.9]) {
  if (!estimate || estimate <= 0 || !price || price <= 0) return { tier: null, label: "No estimate", ratio: null, percentile: null };
  const ratio = price / estimate;
  const pc = percentileOf(Math.log(ratio), qv);
  const cuts = [outer[0] / 2, outer[0], 0.25, 0.75, outer[1], Infinity];
  const i = cuts.findIndex((lim) => (lim < 0.5 ? pc < lim : pc <= lim));
  const [, tier, label] = TIERS[i];
  return { tier, label, ratio: Math.round(ratio * 1000) / 1000, percentile: Math.round(pc * 100) };
}

// the asking price at a given percentile of similar cars' prices
export const priceAtPercentile = (estimate, qv, q) => estimate * Math.exp(qv[SPREAD_QS.indexOf(q)]);

// Closest non-increasing sequence (pool-adjacent-violators), so the chart never shows a car gaining value with age.
export function nonIncreasing(values) {
  const blocks = [];
  for (const v of values) {
    blocks.push([v, 1]);
    while (blocks.length > 1 && blocks[blocks.length - 2][0] / blocks[blocks.length - 2][1] < blocks[blocks.length - 1][0] / blocks[blocks.length - 1][1]) {
      const [s, c] = blocks.pop();
      blocks[blocks.length - 1][0] += s;
      blocks[blocks.length - 1][1] += c;
    }
  }
  return blocks.flatMap(([s, c]) => Array(c).fill(s / c));
}
