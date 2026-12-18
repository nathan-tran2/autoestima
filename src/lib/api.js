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
  (files[name] ||= fetch(`${BASE}data/${name}.json?v=${__DATA_VERSION__}`)
    .then((r) => {
      if (!r.ok) throw new Error(`Couldn't load ${name}.json`);
      return r.json();
    })
    .catch((e) => {
      delete files[name]; // a failed download can be retried
      throw e;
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
      // a crashed worker (e.g. out of memory) fails every waiting request and is restarted next time
      w.onerror = (e) => {
        e.preventDefault?.();
        for (const p of waiting.values()) p.reject(new Error("The model stopped unexpectedly. Please try again."));
        waiting.clear();
        w.terminate();
        w = null;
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
export async function exportTextEmbeddings(onProgress, templates = null) {
  const flat = await clipWorker("export-text", templates && { templates }, onProgress);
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
const SORTS = { savings: ["deal_gap", false], deal: ["deal_ratio", true], price: ["price", true], price_desc: ["price", false], newest: ["year", false], miles: ["odometer", true], added: ["id", false] };
const DEAL_GROUPS = { great: ["S", "A"], good: ["S", "A", "B"], fair: ["C"], over: ["D", "F"] }; // "over": high or overpriced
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
      (!(f.sane === true || f.sane === "true") || believable(r))
  );
}

async function catalog(p = {}) {
  const [col, asc] = SORTS[p.sort] || SORTS.savings;
  const rows = filterListings(await allListings(), p);
  // sorting by savings or deal: odd prices (far off our estimate, no mileage) go last, not first
  const firstBelievable = p.sort === "savings" || p.sort === "deal" || !p.sort;
  rows.sort((a, b) => {
    if (firstBelievable) {
      const d = Number(believable(b)) - Number(believable(a));
      if (d) return d;
    }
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
    (r) => believable(r) && r.family && !/\|(Unknown|Other)$/.test(r.family)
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
// the MSRP data stops in 2017, so a model still priced in 2016-17 is assumed to continue too
const famEnd = (f) => (f.np && f.years[1] >= 2016 ? currentYear() + 1 : openEnd(f.years[1]));
// a trim keeps showing for 3 years after its last listing while the model itself continues
// (our listings have the Camry LE through 2017, but it was sold in 2018-2021 too)
const trimEnd = (f, hi) => Math.min(famEnd(f), openEnd(hi + 3));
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
  // makes from our listings, plus makes we only know new prices for (Lamborghini, McLaren...)
  const known = [...new Set([...meta.manufacturers, ...Object.keys(veh)])]
    .filter((m) => m !== "unknown" && m !== "land rover")
    .sort((a, b) => makeName(a).localeCompare(makeName(b)));
  if (!year) return known;
  return known.filter((m) => !veh[m] || veh[m].some((f) => f.years[0] - 1 <= year && year <= famEnd(f)));
}

async function vehicleModels(make, year) {
  const veh = await load("vehicles");
  const fams = (veh[make] || []).filter((f) => !year || (f.years[0] - 1 <= year && year <= famEnd(f)));
  return {
    source: "data",
    models: fams.map((f) => ({
      key: famKey(f.label),
      label: f.label,
      trims: Object.entries(f.trims)
        .filter(([, [lo, hi]]) => !year || (lo - 1 <= year && year <= trimEnd(f, hi)))
        .map(([t]) => t),
    })),
  };
}

async function vehicleYears(make, model, trim) {
  const veh = await load("vehicles");
  const f = (veh[make] || []).find((x) => famKey(x.label) === famKey(model));
  if (!f) return { source: "data", years: [], label: "" };
  const [lo, hi] = trim && f.trims[trim] ? f.trims[trim] : f.years;
  const end = trim && f.trims[trim] ? trimEnd(f, hi) : famEnd(f);
  const years = [];
  for (let y = lo; y <= end; y++) years.push(y);
  const label = end > DATA_END ? `${lo}–present` : yearRanges(years);
  return { source: f.np ? "new-price" : "data", years, label };
}

// Cars we only have new prices for (vehicles.json entries with np: true) carry their specs from the
// MSRP data, so a Lamborghini isn't estimated as an "average" car of unknown body and drive.
async function newPriceFamily(make, model) {
  const veh = await load("vehicles");
  return (veh[make] || []).find((f) => f.np && famKey(f.label) === famKey(model)) || null;
}
async function withSpecs(c) {
  const f = await newPriceFamily(String(c.manufacturer || "").toLowerCase(), c.model);
  if (!f) return c;
  const out = { ...c };
  for (const [k, v] of Object.entries(f.defaults || {})) if (out[k] == null || out[k] === "") out[k] = v;
  return out;
}

async function yearWarning(c) {
  const r = await vehicleYears(c.manufacturer, c.model, c.trim);
  if (!r.years.length || r.years.includes(Number(c.year))) return null;
  if (r.source === "new-price") return `Our new-price data has the ${makeName(c.manufacturer)} ${c.model} for ${r.label}, so this ${c.year} uses the closest year's price when new. If you know its actual MSRP, add it under More details.`;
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
      tiers: TIERS.map(([p, tier, label]) => ({ tier, label, max_percentile: p === Infinity ? null : p })),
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
      const np = await newPriceFamily(m, params.model);
      const d = np?.defaults || meta.defaults[`${m}|${String(params.model || "").toLowerCase()}`] || meta.defaults[m] || {};
      return { type: d.type, drive: d.drive, fuel: d.fuel, transmission: d.transmission, cylinders: d.cylinders };
    }
    case path === "/estimate": {
      const out = await priceWorker("estimate", { inputs: withTrim(await withSpecs(body), meta), yearsAhead: body.years_ahead || 5 });
      const warn = await yearWarning(body).catch(() => null);
      if (warn) {
        out.notes.unshift(warn);
        out.year_warning = warn;
      }
      return out;
    }
    case path === "/comps": {
      // the closest real listings to the car being valued: same model, similar year and mileage
      const L = await allListings();
      const squash = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const mk = String(params.make || "").toLowerCase();
      const make = mk === "land rover" ? "rover" : mk;
      const fam = squash(params.model);
      const trim = squash(params.trim);
      const year = Number(params.year), odo = Number(params.odometer) || null;
      if (!make || !fam || !year) return [];
      const same = L.filter((x) => {
        if (x.manufacturer !== make) return false;
        const f = squash(String(x.family || "").split("|")[1]);
        return f === fam || squash(x.model).startsWith(fam);
      });
      const title = String(params.title_status || "clean").toLowerCase();
      const cond = String(params.condition || "").toLowerCase();
      const st = String(params.state || "").toLowerCase();
      // distance: model years apart + miles apart / 25k, a different title costs a lot (a rebuilt car
      // isn't a comparable for a clean one), condition and place a little; same trim helps
      const scored = same
        .filter((x) => Math.abs(x.year - year) <= 3 && x.price >= 1000 && x.deal_ratio > 0.4 && x.deal_ratio < 2.5)
        .map((x) => {
          const sameTrim = trim && squash(x.model).includes(trim);
          const titleOff = (x.title_status || "clean") !== title;
          const d =
            Math.abs(x.year - year) +
            (odo && x.odometer ? Math.abs(x.odometer - odo) / 25000 : 0.5) +
            (titleOff ? 1.5 : 0) +
            (cond && x.condition && x.condition !== "unknown" && x.condition !== cond ? 0.3 : 0) +
            (st && x.state === st ? -0.3 : 0) -
            (sameTrim ? 0.5 : 0);
          const why = [
            x.year === year ? "same year" : `${Math.abs(x.year - year)} yr ${x.year > year ? "newer" : "older"}`,
            odo && x.odometer ? (Math.abs(x.odometer - odo) < 5000 ? "similar miles" : `${Math.round(Math.abs(x.odometer - odo) / 1000)}k ${x.odometer > odo ? "more" : "fewer"} miles`) : null,
            sameTrim ? "same trim" : null,
            titleOff ? `${x.title_status} title` : null,
            st && x.state === st ? "same state" : null,
          ].filter(Boolean);
          return { x: { ...x, reasons: [why.join(" · ")] }, d };
        })
        .filter((r) => r.d <= 3) // fewer than four is better than a poor match
        .sort((a, b) => a.d - b.d)
        .slice(0, Number(params.n) || 4)
        .map(({ x }) => x);
      return scored;
    }
    case path === "/parse-listing": {
      const { parseListing } = await import("./parseListing.js");
      const veh = await load("vehicles");
      const text = String(body?.text || "");
      const makes = Object.keys(veh);
      const fams = (mk) => (veh[mk] || []).map((f) => ({ label: f.label, trims: Object.keys(f.trims || {}) }));
      const out = parseListing(text, makes, fams);
      // a VIN in the text: NHTSA's decoder gives the exact year, make, model, trim and specs
      const { findVin, decodeVin } = await import("./vin.js");
      const vin = findVin(text);
      if (vin) {
        out.vin = vin;
        try {
          const d = await decodeVin(vin);
          const { year, manufacturer, model, trim } = parseListing(d.text, makes, fams);
          Object.assign(out, d.fields, year && { year }, manufacturer && { manufacturer });
          // the decoded model wins; if it isn't in our menus, drop any guess from the rest of the text
          delete out.model;
          delete out.trim;
          if (model) Object.assign(out, { model }, trim && { trim });
          out.vin_decoded = d.text;
        } catch (e) {
          out.vin_error = e.message || "Couldn't decode that VIN";
        }
      }
      return out;
    }
    case path === "/new-price":
      return priceWorker("new-price", { make: String(params.make || "").toLowerCase(), model: params.model || "", year: params.year });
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
    case path === "/catalog/facets": {
      // what the Shop filters can actually find: { make: { toyota: 512, ... }, type: {...}, color: {...} }
      const out = { make: {}, type: {}, color: {} };
      for (const r of await allListings()) {
        out.make[r.manufacturer] = (out.make[r.manufacturer] || 0) + 1;
        if (r.type && r.type !== "unknown") out.type[r.type] = (out.type[r.type] || 0) + 1;
        if (r.paint_color && r.paint_color !== "unknown") out.color[r.paint_color] = (out.color[r.paint_color] || 0) + 1;
      }
      return out;
    }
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
    case path === "/future-value": // { inputs, years, mpy } -> value now and after `years` at `mpy` miles a year
      return priceWorker("future-value", { inputs: withTrim(await withSpecs(body.inputs || {}), meta), years: body.years, mpy: body.mpy });
    case path === "/mpg": {
      // EPA-rated city/highway MPG for the model year, nearest year 2001-2018 (Car Features and MSRP data,
      // plus EPA's vehicle file for 2018 and for Jeep, MINI and post-2010 Ram; model/export_epa_mpg.mjs)
      const [{ NewPrice }, table] = await Promise.all([import("../engine/msrp.js"), load("mpg")]);
      const hit = new NewPrice(table).lookup(String(params.make || "").toLowerCase(), String(params.model || ""), Number(params.year));
      if (!hit) return null;
      const [city, hwy, electric] = hit.price;
      return { city, hwy, combined: Math.round(1 / (0.55 / city + 0.45 / hwy)), electric: !!electric, year: hit.year, gap: hit.gap };
    }
    case path === "/values": // { cars: [inputs...] } -> today's-market value of each (null if we can't price it)
      return priceWorker("values", { inputs: await Promise.all((body.cars || []).map(async (c) => withTrim(await withSpecs(c), meta))) });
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
