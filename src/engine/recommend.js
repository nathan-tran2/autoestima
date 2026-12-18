// "For you" feed: a content-based taste profile from the questionnaire plus what the visitor
// views, saves and values (older activity fades with a 21-day half-life). Ported from recommend.py.
import { makeName } from "../lib/names.js";

const EVENT_WEIGHTS = { view: 1, save: 3, valuation: 2, listing: 1.5 };
const PREF_WEIGHT = 3; // one questionnaire pick counts like three views
const HALF_LIFE_DAYS = 21;
const MIN_EVENTS = 3;
const USE_CASE_TYPES = {
  commute: ["sedan", "hatchback"],
  family: ["SUV", "mini-van", "wagon"],
  work: ["pickup", "truck", "van"],
  fun: ["coupe", "convertible"],
  offroad: ["SUV", "pickup", "offroad"],
  first: ["sedan", "hatchback"],
};
const PRIORITIES = new Set(["deal", "price", "low_miles", "newer"]);

const decay = (at, now) => (at ? 0.5 ** (Math.max((now - new Date(at)) / 864e5, 0) / HALF_LIFE_DAYS) : 1);

function wq(values, weights, q) {
  const pairs = values.map((v, i) => [v, weights[i]]).sort((a, b) => a[0] - b[0]);
  const total = pairs.reduce((s, p) => s + p[1], 0);
  if (!pairs.length || total <= 0) return null;
  let acc = 0;
  for (const [v, w] of pairs) {
    acc += w;
    if (acc >= q * total) return v;
  }
  return pairs[pairs.length - 1][0];
}

function top(d, n = 5) {
  const s = Object.values(d).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(d)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([value, v]) => ({ value, share: Math.round((v / s) * 1000) / 1000 }));
}

export function buildProfile(events = [], prefs = null, now = new Date()) {
  prefs = prefs || {};
  const w = { manufacturer: {}, type: {}, fuel: {}, drive: {}, model: {} };
  const add = (k, v, x) => (w[k][v] = (w[k][v] || 0) + x);
  const prefTypes = [...(prefs.types || [])];
  for (const t of USE_CASE_TYPES[prefs.use_case] || []) if (!prefTypes.includes(t)) add("type", t, PREF_WEIGHT / 2);
  for (const t of prefTypes) add("type", t, PREF_WEIGHT);
  for (const m of prefs.makes || []) add("manufacturer", m, PREF_WEIGHT);
  for (const f of prefs.fuels || []) add("fuel", f, PREF_WEIGHT);
  if (prefs.drive && prefs.drive !== "any") add("drive", prefs.drive, PREF_WEIGHT);

  const prices = [], pw = [], odos = [], ow = [], years = [], yw = [];
  for (const ev of events) {
    const car = ev.car || {};
    const x = (EVENT_WEIGHTS[ev.kind] || 1) * decay(ev.at, now);
    for (const k of Object.keys(w)) {
      const v = car[k];
      if (v && v !== "unknown") add(k, k === "model" ? `${car.manufacturer}|${v}` : v, x);
    }
    const price = car.price || car.estimate;
    if (price) {
      prices.push(Number(price));
      pw.push(x);
      if (car.odometer) odos.push(Number(car.odometer)), ow.push(x);
      if (car.year) years.push(Number(car.year)), yw.push(x);
    }
  }
  const hasPrefs = Object.keys(prefs).length > 0;
  const profile = {
    events: events.length,
    from_quiz: hasPrefs,
    makes: top(w.manufacturer),
    types: top(w.type, 4),
    fuels: top(w.fuel, 3),
    drives: top(w.drive, 3),
    models: top(w.model, 5),
    price: null,
    max_odometer: null,
    min_year: null,
    priorities: (prefs.priorities || []).filter((p) => PRIORITIES.has(p)),
    use_case: prefs.use_case || null,
    cold_start: events.length < MIN_EVENTS && !hasPrefs,
  };
  const budget = prefs.budget || {};
  const hist = prices.length ? { low: wq(prices, pw, 0.15), median: wq(prices, pw, 0.5), high: wq(prices, pw, 0.85) } : null;
  if (budget.max) {
    let lo = Number(budget.min || 0), hi = Number(budget.max);
    if (hist && prices.length >= 15) (lo = 0.75 * lo + 0.25 * hist.low), (hi = 0.75 * hi + 0.25 * hist.high);
    lo = Math.max(lo, 500);
    profile.price = { low: Math.round(lo), median: Math.round(Math.sqrt(lo * hi)), high: Math.round(hi) };
  } else if (hist) profile.price = { low: Math.round(hist.low), median: Math.round(hist.median), high: Math.round(hist.high) };
  if (prefs.max_miles) profile.max_odometer = Number(prefs.max_miles);
  else if (odos.length) profile.max_odometer = Math.round(wq(odos, ow, 0.85));
  if (prefs.min_year) profile.min_year = Number(prefs.min_year);
  else if (years.length) profile.min_year = wq(years, yw, 0.15);
  return profile;
}

const aff = (items, value) => {
  if (!items.length) return 0;
  const hit = items.find((it) => it.value === value);
  return hit ? hit.share / items[0].share : 0;
};

export function scoreListing(car, p) {
  const reasons = [];
  const pri = new Set(p.priorities || []);
  const makeA = aff(p.makes, car.manufacturer);
  const typeA = aff(p.types, car.body || car.type);
  const modelA = aff(p.models, `${car.manufacturer}|${car.model}`);
  const fuelA = aff(p.fuels, car.fuel);
  const driveA = aff(p.drives, car.drive);
  let priceFit = 0.5, fits = 1;
  if (p.price && car.price) {
    const lo = Math.max(p.price.low, 1), mid = Math.max(p.price.median, 1), hi = Math.max(p.price.high, 1);
    const price = Number(car.price);
    const sigma = Math.max(0.25, (Math.log(hi) - Math.log(lo)) / 2);
    const z = (Math.log(price) - Math.log(mid)) / sigma;
    priceFit = Math.exp(-0.5 * z * z);
    if (pri.has("price") && lo <= price && price <= mid) priceFit = 1;
    if (lo * 0.9 <= price && price <= hi * 1.08) reasons.push(`In your budget ($${lo.toLocaleString()}–$${hi.toLocaleString()})`);
    else if (price > hi * 1.08) fits *= 0.25;
    else fits *= 0.5;
  }
  const deal = { S: 1, A: 0.8, B: 0.6, C: 0.4, D: 0.15, F: 0 }[car.deal_tier] ?? 0.3;
  if (p.max_odometer && car.odometer && car.odometer > p.max_odometer * 1.08) fits *= 0.4;
  if (p.min_year && car.year && car.year < p.min_year) fits *= 0.4;
  const wt = { make: 0.26, model: 0.08, type: 0.22, price: 0.22, deal: 0.1, fuel: 0.06, drive: 0.06 };
  if (pri.has("deal")) wt.deal += 0.12;
  let score = fits * (wt.make * makeA + wt.model * modelA + wt.type * typeA + wt.price * priceFit + wt.deal * deal + wt.fuel * fuelA + wt.drive * driveA);
  if (pri.has("low_miles") && car.odometer) score *= 1 + 0.2 * Math.max(0, 1 - car.odometer / 150000);
  if (pri.has("newer") && car.year) score *= 1 + 0.15 * Math.max(0, Math.min(1, (car.year - 2005) / 15));
  if (makeA >= 0.5) reasons.unshift(`${makeName(car.manufacturer)} is one of your top makes`);
  if (typeA >= 0.5 && (car.body || car.type)) reasons.push(`The kind of ${car.body || car.type} you're after`);
  if (["S", "A"].includes(car.deal_tier) && car.estimate && car.price) reasons.push(`$${Math.round(car.estimate - car.price).toLocaleString()} under our estimate`);
  if (pri.has("low_miles") && car.odometer && car.odometer < 60000) reasons.push("Low miles");
  return [score, reasons];
}

// odometers people type when they don't want to say: 123456, 11111, 999999...
const placeholderMiles = (o) => /^(\d)\1{4,}$/.test(String(o)) || ["12345", "123456", "1234567", "234567"].includes(String(o));

// Listings fit to feature (feeds, hero, deal sorts): a real price (not a payment or deposit, far from
// our estimate either way), a known model and a real-looking mileage. Your own listings always count.
export const believable = (c) =>
  c.source === "user" ||
  ((c.price || 0) >= 2500 &&
    (c.deal_ratio == null || (c.deal_ratio >= 0.6 && c.deal_ratio <= 1.8)) &&
    !["unknown", "other"].includes(c.model) &&
    Number(c.odometer) > 0 &&
    !placeholderMiles(Math.round(Number(c.odometer))));

export function recommend(candidates, profile, exclude = [], limit = 24, perModel = 2) {
  const ex = new Set(exclude);
  const pool = candidates.filter((c) => believable(c) && !ex.has(c.id));
  const seen = {};
  const out = [];
  if (profile.cold_start) {
    // New visitor: a varied mix of real deals across price ranges, not just the cheapest cars.
    const order = { S: 0, A: 1, B: 2 };
    const deals = pool.filter((c) => (c.price || 0) >= 5000).sort((a, b) => (order[a.deal_tier] ?? 9) - (order[b.deal_tier] ?? 9) || (a.deal_ratio ?? 9) - (b.deal_ratio ?? 9));
    for (const c of deals) {
      const k = `${c.manufacturer}|${c.model}`;
      if ((seen[k] || 0) >= perModel) continue;
      seen[k] = (seen[k] || 0) + 1;
      out.push({ ...c, score: null, reasons: [] });
      if (out.length >= limit) break;
    }
    return out;
  }
  const scored = pool.map((c) => [...scoreListing(c, profile), c]).sort((a, b) => b[0] - a[0]);
  const dupes = new Set();
  for (const [s, why, c] of scored) {
    const k = `${c.manufacturer}|${c.model}`;
    const fp = `${k}|${c.year}|${c.price}|${c.odometer}`;
    if ((seen[k] || 0) >= perModel || dupes.has(fp)) continue;
    seen[k] = (seen[k] || 0) + 1;
    dupes.add(fp);
    out.push({ ...c, score: Math.round(s * 1000) / 1000, reasons: why.slice(0, 3) });
    if (out.length >= limit) break;
  }
  return out;
}
