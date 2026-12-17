// Turns form inputs into one model row. Ported from the old FastAPI backend (features.py, main.py)
// so the browser builds exactly the same features the model was trained on.

export const CONDITIONS = ["new", "like new", "excellent", "good", "fair", "salvage", "unknown"];
export const TITLE_STATUSES = ["clean", "rebuilt", "salvage", "lien", "missing", "parts only", "unknown"];
export const ACCIDENT_HINTS = {
  none: "No accidents: keep the title clean and pick the condition that fits.",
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
    if (combo in known || !(trim.toLowerCase() in known)) model = `${model} ${trim}`;
    else model = trim;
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
    miles_per_year: Math.min(mpy, 50000),
    cylinders: cyl == null || cyl === "" ? NaN : Number(cyl),
    log_msrp: np ? Math.log(np.price) : NaN,
    msrp_gap: np ? np.gap : NaN,
    // model family: "toyota|camry", "toyota|camry le" (helps rare trims borrow from their family)
    model1: `${make}|${model.split(" ")[0]}`,
    model2: `${make}|${model.split(" ").slice(0, 2).join(" ")}`,
  };
}

// (max price / estimate, tier, label)
export const TIERS = [
  [0.8, "S", "Steal"],
  [0.9, "A", "Great deal"],
  [0.97, "B", "Good deal"],
  [1.05, "C", "Fair price"],
  [1.15, "D", "Pricey"],
  [Infinity, "F", "Overpriced"],
];

export function dealTier(price, estimate) {
  if (!estimate || estimate <= 0 || !price || price <= 0) return { tier: null, label: "No estimate", ratio: null };
  const ratio = price / estimate;
  const [, tier, label] = TIERS.find(([lim]) => ratio <= lim);
  return { tier, label, ratio: Math.round(ratio * 1000) / 1000 };
}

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
