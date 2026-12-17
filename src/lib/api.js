// The whole "backend" runs in the browser. Pages still call api("/estimate", ...) like they did
// against the old FastAPI server; this file answers those calls from static data files and two
// Web Workers (the price model and the photo model).
import { ACCIDENT_HINTS, CONDITIONS, TIERS, TITLE_STATUSES, currentYear, withTrim } from "../engine/features";
import { believable, buildProfile, recommend } from "../engine/recommend";
import { makeName } from "./names";

export * from "./names";

const BASE = import.meta.env.BASE_URL;
const files = {};
export const load = (name) =>
  (files[name] ||= fetch(`${BASE}data/${name}.json`).then((r) => {
    if (!r.ok) throw new Error(`Couldn't load ${name}.json`);
    return r.json();
  }));

// ---- workers -------------------------------------------------------------------------------
function workerClient(make) {
  let w = null, n = 0;
  const waiting = new Map();
  return (type, payload, onProgress) => {
    if (!w) {
      w = make();
      w.onmessage = (e) => {
        const { id, ok, out, error, progress } = e.data;
        const p = waiting.get(id);
        if (!p) return;
        if (progress) return p.onProgress?.(progress);
        waiting.delete(id);
        ok ? p.resolve(out) : p.reject(new Error(error));
      };
    }
    const id = ++n;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject, onProgress });
      w.postMessage({ id, type, base: new URL(BASE, location.href).href, payload });
    });
  };
}
const priceWorker = workerClient(() => new Worker(new URL("../engine/price.worker.js", import.meta.url), { type: "module" }));
const clipWorker = workerClient(() => new Worker(new URL("../engine/clip.worker.js", import.meta.url), { type: "module" }));
export const warmPriceModel = () => priceWorker("warm").catch(() => {});
// Maintainer tool: compute the photo model's text embeddings and download them as clip_text.bin
// (then commit it to public/data/ so visitors skip the text model). Run autoestimaExportText() in the console.
export async function exportTextEmbeddings(onProgress) {
  const flat = await clipWorker("export-text", null, onProgress);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([flat.buffer], { type: "application/octet-stream" }));
  a.download = "clip_text.bin";
  a.click();
  return flat.length;
}

// ---- the visitor's own listings (Sell page), kept in this browser ----------------------------
const MINE = "ae-my-listings";
export function myListings() {
  try {
    return JSON.parse(localStorage.getItem(MINE)) || [];
  } catch {
    return [];
  }
}
function saveMine(list) {
  localStorage.setItem(MINE, JSON.stringify(list));
}

let listingsCache;
async function allListings() {
  if (!listingsCache) {
    const rows = await load("listings");
    rows.forEach((r) => (r.deal_gap = r.estimate - r.price));
    listingsCache = rows;
  }
  return [...myListings(), ...listingsCache];
}

// ---- catalog ------------------------------------------------------------------------------
const SANE_RATIO = [0.5, 1.8];
const SANE_MIN_PRICE = 2500;
const SORTS = { savings: ["deal_gap", false], deal: ["deal_ratio", true], price: ["price", true], price_desc: ["price", false], newest: ["year", false], miles: ["odometer", true], added: ["id", false] };
const DEAL_GROUPS = { great: ["S", "A"], good: ["S", "A", "B"], fair: ["C"], over: ["D", "F"] };
const TYPE_GROUP = { truck: ["truck", "pickup"] };

function filterListings(rows, f) {
  const n = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
  const tiers = DEAL_GROUPS[f.deal || ""];
  const types = f.type ? TYPE_GROUP[f.type] || [f.type] : null;
  const q = f.q ? String(f.q).toLowerCase() : null;
  return rows.filter(
    (r) =>
      (!f.make || r.manufacturer === f.make) &&
      (!types || types.includes(r.body)) &&
      (!f.color || r.paint_color === f.color) &&
      (!q || r.model.includes(q) || `${r.manufacturer} ${r.model}`.includes(q)) &&
      (!f.family || r.family === f.family) &&
      (n(f.min_price) == null || r.price >= n(f.min_price)) &&
      (n(f.max_price) == null || r.price <= n(f.max_price)) &&
      (n(f.max_miles) == null || (r.odometer ?? 0) <= n(f.max_miles)) &&
      (n(f.min_year) == null || (r.year ?? 0) >= n(f.min_year)) &&
      (!tiers || tiers.includes(r.deal_tier)) &&
      (!f.seller || (f.seller === "me" && r.source === "user")) &&
      (!(f.sane === true || f.sane === "true") || (r.price >= SANE_MIN_PRICE && r.deal_ratio >= SANE_RATIO[0] && r.deal_ratio <= SANE_RATIO[1] && !["unknown", "other"].includes(r.model)))
  );
}

async function catalog(p = {}) {
  const [col, asc] = SORTS[p.sort] || SORTS.savings;
  const rows = filterListings(await allListings(), p);
  rows.sort((a, b) => {
    const x = a[col], y = b[col];
    if (x == null && y == null) return a.id - b.id;
    if (x == null) return 1;
    if (y == null) return -1;
    return (asc ? x - y : y - x) || a.id - b.id;
  });
  const size = Math.min(Math.max(Number(p.page_size) || 24, 1), 60);
  const start = Math.max(Number(p.page) || 0, 0) * size;
  return { items: rows.slice(start, start + size), total: rows.length };
}

const LINEUP = [
  ["suv", "SUVs", ["SUV"]],
  ["sedan", "Sedans", ["sedan"]],
  ["truck", "Trucks", ["truck", "pickup"]],
  ["coupe", "Coupes & Convertibles", ["coupe", "convertible"]],
  ["hatch", "Hatchbacks & Wagons", ["hatchback", "wagon"]],
  ["van", "Vans & Minivans", ["van", "mini-van"]],
];
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const quantile = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
};
const mode = (a) => {
  const c = {};
  a.forEach((x) => (c[x] = (c[x] || 0) + 1));
  return Object.entries(c).sort((x, y) => y[1] - x[1])[0]?.[0];
};

let lineupCache;
async function lineup(per = 12) {
  if (lineupCache) return lineupCache;
  const rows = (await load("listings")).filter(
    (r) => r.price >= SANE_MIN_PRICE && r.deal_ratio >= 0.5 && r.deal_ratio <= 1.8 && !["unknown", "other"].includes(r.model) && r.family && !/\|(Unknown|Other)$/.test(r.family)
  );
  const byFam = {};
  rows.forEach((r) => (byFam[r.family] ||= []).push(r));
  const out = [];
  for (const [key, label, bodies] of LINEUP) {
    const fams = Object.entries(byFam).filter(([, g]) => bodies.includes(mode(g.map((r) => r.body))));
    const models = fams
      .filter(([, g]) => g.length >= 3)
      .map(([fam, g]) => {
        const [make, name] = fam.split("|");
        return {
          family: fam, make, name, manufacturer: g[0].manufacturer, model: mode(g.map((r) => r.model)), body: mode(g.map((r) => r.body)),
          count: g.length, price: median(g.map((r) => r.price)), from: quantile(g.map((r) => r.price), 0.1), estimate: median(g.map((r) => r.estimate)),
          years: [Math.min(...g.map((r) => r.year)), Math.max(...g.map((r) => r.year))], great: g.filter((r) => ["S", "A"].includes(r.deal_tier)).length,
          photo: (g.find((r) => r.photo_exact) || g[0]).photo,
        };
      })
      .sort((a, b) => b.count - a.count);
    if (models.length) out.push({ key, label, count: fams.reduce((s, [, g]) => s + g.length, 0), models: models.slice(0, per) });
  }
  return (lineupCache = out);
}

// ---- year / make / model / trim menus (years each model and trim shows up in our listings) ----
const DATA_END = 2021; // the listings stop in 2021: a model still listed then is assumed to continue
const openEnd = (hi) => (hi >= DATA_END - 2 ? currentYear() + 1 : hi);
const famKey = (s) => String(s || "").toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();

export function yearRanges(years) {
  if (!years.length) return "";
  const out = [];
  let start = years[0], prev = years[0];
  for (const y of [...years.slice(1), null]) {
    if (y !== prev + 1) {
      out.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = y;
    }
    prev = y;
  }
  return out.join(", ");
}

async function vehicleMakes(year) {
  const [veh, meta] = await Promise.all([load("vehicles"), load("meta")]);
  const known = meta.manufacturers.filter((m) => m !== "unknown" && m !== "land rover");
  if (!year) return known;
  return known.filter((m) => !veh[m] || veh[m].some((f) => f.years[0] - 1 <= year && year <= openEnd(f.years[1])));
}

async function vehicleModels(make, year) {
  const veh = await load("vehicles");
  const fams = (veh[make] || []).filter((f) => !year || (f.years[0] - 1 <= year && year <= openEnd(f.years[1])));
  return {
    source: "data",
    models: fams.map((f) => ({
      key: famKey(f.label),
      label: f.label,
      trims: Object.entries(f.trims)
        .filter(([, [lo, hi]]) => !year || (lo - 1 <= year && year <= openEnd(hi)))
        .map(([t]) => t),
    })),
  };
}

async function vehicleYears(make, model, trim) {
  const veh = await load("vehicles");
  const f = (veh[make] || []).find((x) => famKey(x.label) === famKey(model));
  if (!f) return { source: "data", years: [], label: "" };
  const [lo, hi] = trim && f.trims[trim] ? f.trims[trim] : f.years;
  const years = [];
  for (let y = lo; y <= openEnd(hi); y++) years.push(y);
  const label = openEnd(hi) > DATA_END ? `${lo}–present` : yearRanges(years);
  return { source: "data", years, label };
}

async function yearWarning(c) {
  const r = await vehicleYears(c.manufacturer, c.model, c.trim);
  if (!r.years.length || r.years.includes(Number(c.year))) return null;
  return `Our listings only include the ${makeName(c.manufacturer)} ${c.model}${c.trim ? ` ${c.trim}` : ""} for model years ${r.label}. The estimate below treats it as a ${c.year} car anyway.`;
}

// ---- meta ---------------------------------------------------------------------------------
let metaPromise;
export function getMeta() {
  metaPromise ||= load("meta")
    .then((m) => ({
      ...m,
      model_version: m.version,
      manufacturers: m.manufacturers.filter((x) => x !== "unknown" && x !== "land rover"),
      conditions: CONDITIONS,
      title_statuses: TITLE_STATUSES,
      accident_hints: ACCIDENT_HINTS,
      tiers: TIERS.map(([r, tier, label]) => ({ tier, label, max_ratio: r === Infinity ? null : r })),
      test_metrics: m.metrics.find((r) => r.set === "test"),
      current_year: currentYear(),
    }))
    .catch((e) => {
      metaPromise = null;
      throw e;
    });
  return metaPromise;
}

// ---- router -------------------------------------------------------------------------------
export async function api(path, { method = "GET", body, form, params = {}, onProgress } = {}) {
  const meta = await load("meta");
  const seg = path.split("/").filter(Boolean);
  switch (true) {
    case path === "/meta":
      return getMeta();
    case seg[0] === "models":
      return Object.entries(meta.models_by_make[decodeURIComponent(seg[1]).toLowerCase()] || {})
        .filter(([k]) => k !== "unknown")
        .sort((a, b) => b[1] - a[1])
        .map(([model, count]) => ({ model, count }));
    case path === "/defaults": {
      const m = String(params.make || "").toLowerCase();
      const d = meta.defaults[`${m}|${String(params.model || "").toLowerCase()}`] || meta.defaults[m] || {};
      return { type: d.type, drive: d.drive, fuel: d.fuel, transmission: d.transmission, cylinders: d.cylinders };
    }
    case path === "/estimate": {
      const out = await priceWorker("estimate", { inputs: withTrim(body, meta), yearsAhead: body.years_ahead || 5 });
      const warn = await yearWarning(body).catch(() => null);
      if (warn) {
        out.notes.unshift(warn);
        out.year_warning = warn;
      }
      return out;
    }
    case path === "/vehicles/makes":
      return vehicleMakes(Number(params.year) || null);
    case path === "/vehicles/models":
      return vehicleModels(String(params.make).toLowerCase(), Number(params.year) || null);
    case path === "/vehicles/years":
      return vehicleYears(String(params.make).toLowerCase(), params.model, params.trim);
    case path === "/catalog":
      return catalog(params);
    case path === "/catalog/stats":
      return { total: (await allListings()).length };
    case seg[0] === "catalog" && seg.length === 2: {
      const row = (await allListings()).find((r) => r.id === Number(seg[1]));
      if (!row) throw new Error("Listing not found");
      return row;
    }
    case path === "/lineup":
      return lineup();
    case path === "/recommendations": {
      const profile = buildProfile(body.events || [], body.prefs);
      const items = recommend(await allListings(), profile, body.exclude_ids || [], body.limit || 24);
      return { profile, items };
    }
    case path === "/listings": {
      const inputs = withTrim(body, meta);
      const s = await priceWorker("score", { inputs, price: body.price });
      const mine = myListings();
      const rec = {
        id: Date.now(),
        source: "user",
        seller_name: "You",
        manufacturer: s.row.manufacturer,
        model: inputs.model.trim().toLowerCase(),
        year: body.year,
        odometer: body.odometer,
        condition: s.row.condition,
        fuel: s.row.fuel,
        title_status: s.row.title_status,
        transmission: s.row.transmission,
        drive: s.row.drive,
        type: s.row.type,
        body: s.row.type !== "unknown" ? s.row.type : "sedan",
        paint_color: s.row.paint_color,
        cylinders: Number.isNaN(s.row.cylinders) ? null : s.row.cylinders,
        state: s.row.state,
        price: body.price,
        estimate: s.estimate,
        deal_tier: s.tier,
        deal_ratio: s.ratio,
        deal_gap: s.estimate - body.price,
        accident_history: body.accident_history || null,
        description: body.description || null,
        photo_url: body.photo_url || null,
        created_at: new Date().toISOString(),
      };
      saveMine([rec, ...mine]);
      return rec;
    }
    case path === "/identify":
      return clipWorker("identify", { file: form.get("photo") }, onProgress);
    case path === "/identify/status":
      return clipWorker("status");
    case path === "/identify/check": // accuracy check on photos of known cars (README)
      return clipWorker("check", body, onProgress);
    default:
      throw new Error(`No local handler for ${method} ${path}`);
  }
}

export function deleteMyListing(id) {
  saveMine(myListings().filter((r) => r.id !== id));
}
export { believable };
