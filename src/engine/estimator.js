// Estimate, likely range, explanation and value curve for one car. Runs inside a Web Worker.
import { DEFAULT_MILES_PER_YEAR, buildRow, currentYear, dealTier, newPriceFor, nonIncreasing } from "./features.js";
import { collectorCheck } from "./collector.js";
import { expectedValue, predict, prepareModel, shap } from "./gbm.js";
import { NewPrice } from "./msrp.js";
import { makeName as makeLabel } from "../lib/names.js";

// a model name in the form the model-factor lookup compares (see Estimator.modelFactorFor)
export const normModel = (m) =>
  String(m || "")
    .toLowerCase()
    .replace(/-/g, "")
    .replace(/\s*&\s*|\s+and\s+/g, " ")
    .replace(/^mazda (\d)\b/, "mazda$1")
    .replace(/\s+/g, " ")
    .trim();

// a trim's first word, the way trim corrections are keyed: "EX-L" -> "exl", "High Country" -> "high"; none for a
// drive or body word, which says nothing about the trim level (model/trim_calibrate.mjs)
const NOT_TRIMS = new Set(["awd", "4wd", "fwd", "rwd", "2wd", "4x4", "4x2", "sedan", "coupe", "hatchback", "wagon", "convertible"]);
export const trimWord = (t) => {
  const w = String(t || "").toLowerCase().replace(/-/g, "").split(/[^a-z0-9]+/).find(Boolean) || "";
  return w && !NOT_TRIMS.has(w) ? w : "";
};

const money = (v) => `$${Math.round(v).toLocaleString()}`;

// Thrown when we have neither listings nor a new price for a car (e.g. a 2020 McLaren 720S).
export class NeedsNewPrice extends Error {}

const PRETTY = {
  manufacturer: "Make", model: "Model", condition: "Condition", fuel: "Fuel", title_status: "Title status",
  transmission: "Transmission", drive: "Drive", type: "Body type", paint_color: "Color", state: "State",
  age: "Age", odometer: "Mileage", miles_per_year: "Miles per year", cylinders: "Cylinders",
  log_msrp: "Price when new", msrp_gap: "New-price year",
};

// Brand groups for the present-day factor. The check sampled most of these makes (market.json lists
// which); the rest share their group's factor.
export const BRAND_GROUPS = {
  jp: { label: "Japanese", makes: ["toyota", "honda", "nissan", "mazda", "subaru", "lexus", "acura", "infiniti", "mitsubishi", "scion"] },
  us: { label: "American", makes: ["ford", "chevrolet", "ram", "gmc", "dodge", "jeep", "chrysler", "buick", "cadillac", "lincoln", "mercury", "pontiac", "saturn"] },
  kr: { label: "Korean", makes: ["hyundai", "kia", "genesis"] },
  eu: { label: "German", makes: ["bmw", "mercedes-benz", "audi", "volkswagen"] },
  tesla: { label: "Tesla", makes: ["tesla"] },
};
// Body-type segments for the same check: across brands, sedans needed a bigger move than trucks.
export const SEGMENTS = {
  truck: { label: "pickups", types: ["pickup", "truck"] },
  suv: { label: "SUVs, vans and wagons", types: ["suv", "offroad", "mini-van", "van", "wagon", "bus"] },
  car: { label: "cars", types: [] }, // sedans, coupes, hatchbacks, convertibles and anything else
};
export function segmentOf(type) {
  const t = String(type || "").toLowerCase();
  return Object.keys(SEGMENTS).find((k) => SEGMENTS[k].types.includes(t)) || "car";
}
export function groupOf(make) {
  const m = String(make || "").toLowerCase();
  return Object.keys(BRAND_GROUPS).find((g) => BRAND_GROUPS[g].makes.includes(m)) || null;
}
const pct = (f) => `${f < 1 ? "−" : "+"}${Math.abs(Math.round((f - 1) * 1000) / 10)}%`;

export class Estimator {
  // main: the listing model; retention: log(price / new price), for cars with few or no listings.
  // market: optional {factor, groups, ...} (data/market.json) that moves 2021 prices to today's market
  constructor(rawModel, meta, rawRetention = null, msrpTable = null, market = null) {
    this.model = prepareModel(rawModel);
    this.ret = rawRetention ? prepareModel(rawRetention) : null;
    this.newPrices = msrpTable ? new NewPrice(msrpTable) : null;
    this.meta = meta;
    this.w = meta.blend_weight ?? 0;
    this.mu = meta.msrp_mean ?? 0;
    this.base = expectedValue(this.model);
    this.baseRet = this.ret ? expectedValue(this.ret) : 0;
    this.market = market && market.factor > 0 ? market : null;
    this.f = this.market ? this.market.factor : 1;
    this.groups = this.market?.groups || {};
    this.segments = this.market?.segments || {};
    this.makeFactors = this.market?.make_factors || {};
    // model factors are keyed "make|base model"; a row's model can carry a trim ("rogue sport sv"), so
    // the lookup takes the longest base model it starts with (model/model_calibrate.mjs)
    // spelling variants count as one name: "f150" and "f-150", "crv" and "cr-v", "mazda 3" and "mazda3",
    // "town and country" and "town country"
    this.modelKeys = {};
    // a model's newest years can carry their own correction, keyed "toyota|tundra@2022+" (market.newer)
    this.newerKeys = {};
    const nf = this.market?.newer?.from, suffix = `@${nf}+`;
    for (const k of Object.keys(this.market?.model_factors || {})) {
      const [mk, md] = k.split("|");
      if (nf && md.endsWith(suffix)) {
        const b = md.slice(0, -suffix.length);
        (this.newerKeys[mk] ||= []).push({ key: b, norm: normModel(b) });
        continue;
      }
      (this.modelKeys[mk] ||= []).push({ key: md, norm: normModel(md) });
    }
    for (const ks of [...Object.values(this.modelKeys), ...Object.values(this.newerKeys)]) ks.sort((a, b) => b.norm.length - a.norm.length);
  }

  row(inputs) {
    const r = buildRow(inputs, this.meta, undefined, this.newPrices);
    // the model name as typed and the model year, for the corrections correctionKey finds (not features:
    // left out of the row's own keys)
    Object.defineProperty(r, "input_model", { value: normModel(inputs.baseModel ?? inputs.model), enumerable: false });
    Object.defineProperty(r, "model_year", { value: Number(inputs.year), enumerable: false });
    Object.defineProperty(r, "input_trim", { value: trimWord(inputs.trim), enumerable: false });
    return r;
  }

  // blend: we have listings of this model and its new price; main: listings only;
  // retention: no listings of the model (rare or exotic) but we know its new price.
  mode(row) {
    const knownMake = this.meta.manufacturers.includes(row.manufacturer);
    const hasNew = this.ret && !Number.isNaN(row.log_msrp);
    const rare = !knownMake || row.model === "other" || row.model === "unknown";
    if (rare && hasNew) return "retention";
    if (!knownMake) return "none";
    return hasNew ? "blend" : "main";
  }

  // How this brand holds value compared with what the retention model expects, measured on real
  // listings (model/brand_offsets.py). Only used when the car is priced from its new price alone.
  brandOffset(row) {
    return this.meta.brand_offsets?.offsets?.[row.manufacturer] ?? 0;
  }

  brandMeasured(row) {
    return (this.meta.brand_offsets?.listings?.[row.manufacturer] ?? 0) >= 10;
  }

  logPredict(row, mode = this.mode(row)) {
    if (mode === "none") throw new NeedsNewPrice("no data");
    const r = () => predict(this.ret, row) + row.log_msrp;
    if (mode === "retention") return r() + this.brandOffset(row);
    const m = predict(this.model, row);
    if (mode !== "blend") return m;
    const w = this.blendWeight(row);
    return w * r() + (1 - w) * m;
  }

  // Share of the retention model in the blend: grows for models with few listings (see model/train.py).
  blendWeight(row) {
    const n = this.meta.models_by_make[row.manufacturer]?.[row.model] ?? 0;
    const k = this.meta.blend_k ?? 0;
    return this.w + ((1 - this.w) * k) / (n + k || 1);
  }

  band(logPred, mode, row) {
    if (mode === "retention") return row && this.brandMeasured(row) && this.meta.unseen_band_80 ? this.meta.unseen_band_80 : this.meta.unseen_band;
    return this.meta.error_bands[this.bandIndex(logPred, row)];
  }

  // how much to widen a 2021 error band for today's market (1 = not at all). Every car carries doubt about
  // how far its own model's price moved since 2021, which neither the index nor a brand factor can know:
  // market.factor_sd, the spread of that move between models (model/range_calibrate.mjs). Cars outside
  // the brand groups (Volvo, Porsche, Land Rover...) carry it too; they only get the index move. A model
  // with its own correction from dealer ads carries less of that doubt, so it passes its own sd
  // (market.model_factors[...].range_sd, model/model_calibrate.mjs).
  widen(band, sd = this.market?.factor_sd) {
    if (!sd || !band) return 1;
    const sigma = (band.q90 - band.q10) / 2.563; // 10th-90th percentile width of a normal, in SDs
    return sigma > 0 ? Math.sqrt(1 + (sd / sigma) ** 2) : 1;
  }

  // 2021 -> today for a car (a feature row): the Manheim index move, times the brand group's and the
  // body type's factors from the present-day check against Edmunds dealer list prices
  // (model/present_check.mjs), times a make's own correction where its models have priced off their
  // group (model/make_calibrate.mjs: Nissans, for one, came out well above their ads under the
  // Toyota-heavy Japanese factor). Makes outside the groups (Porsche, Land Rover, exotics) get the index
  // move and, if it has one, the make's correction.
  makeFactor(row) {
    const m = this.makeFactors[row.manufacturer];
    return m?.factor > 0 ? m.factor : 1;
  }
  // A model the 2021 listings don't know (priced as "other" for its make: a Ford Maverick) has its correction
  // keyed by the name typed in ("ford|maverick"). A nameplate the listings know from an older, different car
  // (market.reborn: the 2021+ Trailblazer crossover, not the 2002-09 SUV) has its own, keyed by the name and
  // the model year it came back ("chevrolet|trailblazer@2021"), so it doesn't touch the older car. Both are fit
  // like any other correction (model/model_calibrate.mjs).
  correctionKey(row) {
    const m = row.input_model, mk = row.manufacturer;
    if (!m || m === "other" || m === "unknown") return null;
    if (row.model === "other") return `${mk}|${m}`;
    const from = this.market?.reborn?.[`${mk}|${m}`];
    return from && row.model_year >= from ? `${mk}|${m}@${from}` : null;
  }
  // and, for a model we've priced against today's dealer ads, that model's own correction
  modelFactorFor(row) {
    const sk = this.correctionKey(row);
    const sf = sk && this.market?.model_factors?.[sk];
    if (sf?.factor > 0) return { ...sf, model: sk.split("|")[1] };
    const m = normModel(row.model);
    const find = (ks) => ks?.find((k) => m === k.norm || m.startsWith(k.norm + " "));
    // a model's newest years (market.newer.from on) have their own correction where dealer ads of those years
    // have priced it: a redesign since 2021 (a Tundra, a Civic, a Pathfinder) can price far from the older car
    // the correction was fit on (the twenty-first fresh test, model/twentyfirst_check.mjs)
    const nf = this.market?.newer?.from;
    if (nf && row.model_year >= nf) {
      const nh = find(this.newerKeys[row.manufacturer]);
      const f = nh && this.market.model_factors[`${row.manufacturer}|${nh.key}@${nf}+`];
      if (f?.factor > 0) return { ...f, model: nh.key, newer_from: nf };
    }
    // a model's main correction, fit on 2015-21 ads, stops at market.newer.main_until if a test's rule found
    // it hurting the newest years (model/twentythird_check.mjs, rule 1); none until one does
    const until = this.market?.newer?.main_until;
    if (until && row.model_year > until) return null;
    const hit = find(this.modelKeys[row.manufacturer]);
    if (!hit) return null;
    const f = this.market.model_factors[`${row.manufacturer}|${hit.key}`];
    return f?.factor > 0 ? { ...f, model: hit.key } : null;
  }
  modelFactor(row) {
    return this.modelFactorFor(row)?.factor ?? 1;
  }
  // and, for a trim we've priced against dealer ads, that trim's own correction: the price model barely tells
  // one trim of a model from another, so a work-truck F-250 XL priced far over its ads and a Silverado 2500HD
  // High Country far under (model/trim_calibrate.mjs, planned in model/trim_factor_check.md). Keyed by make, the
  // model its main correction is keyed by (else the model as typed) and the trim's first word, whatever the year.
  // Not in use: its planned check failed (Dec 22, 2026), so market.trim_factors isn't set and this is 1.
  trimKey(row) {
    const w = row.input_trim;
    if (!w) return null;
    const sk = this.correctionKey(row);
    const m = normModel(row.model);
    const hit = !sk && this.modelKeys[row.manufacturer]?.find((k) => m === k.norm || m.startsWith(k.norm + " "));
    const md = sk ? sk.split("|")[1] : hit ? hit.key : row.input_model;
    return md ? `${row.manufacturer}|${md}|${w}` : null;
  }
  trimFactorFor(row) {
    const tf = this.market?.trim_factors;
    if (!tf) return null;
    const key = this.trimKey(row);
    const f = key && tf[key];
    return f?.factor > 0 ? { ...f, trim: row.input_trim } : null;
  }
  trimFactor(row) {
    return this.trimFactorFor(row)?.factor ?? 1;
  }
  // and, for model years before market.age_factor.before, a factor for older cars: the first fresh test
  // of 2008-2013 cars (model/fifteenth_check.mjs) found today's dealer ads asking about 13% more than our
  // estimates, more than for newer cars, and its planned rule set this factor from those ads
  ageFactor(row) {
    const a = this.market?.age_factor;
    return a?.factor > 0 && a.before && currentYear() - row.age < a.before ? a.factor : 1;
  }
  // and, for the newest model years (market.new_factor.from on), a factor a fresh test's planned rule sets if
  // our estimates lean one way on them (model/twentieth_check.mjs, rule 2); none until one does
  isNewest(row) {
    const n = this.market?.new_factor;
    return !!n?.from && currentYear() - row.age >= n.from;
  }
  newFactor(row) {
    const n = this.market?.new_factor;
    return n?.factor > 0 && this.isNewest(row) ? n.factor : 1;
  }
  // and, past a mileage, a factor a planned rule sets (model/mileage_calibrate.mjs, checked by a fresh test): our
  // estimates ran high on high-mileage cars in the fresh tests, more so on older ones. log factor = per_100k
  // (per_100k_older before market.mileage_factor.before) times the miles past from_miles, in 100,000s, up to
  // cap_miles. None until set.
  mileageFactor(row) {
    const m = this.market?.mileage_factor;
    if (!m?.from_miles) return 1;
    const odo = Math.min(Number(row.odometer) || 0, m.cap_miles ?? 300000);
    if (odo <= m.from_miles) return 1;
    const older = !!m.before && currentYear() - row.age < m.before;
    const s = older ? m.per_100k_older ?? m.per_100k : m.per_100k;
    return s ? Math.exp((s * (odo - m.from_miles)) / 100000) : 1;
  }
  // and for the state the car is in, a shrunk factor a planned rule sets (model/state_calibrate.mjs, checked by a
  // fresh test): asking prices since 2021 moved differently by region than the 2021 listings' state effect. None
  // until set.
  stateFactor(row) {
    const f = this.market?.state_factors?.factors?.[row.state];
    return f > 0 ? f : 1;
  }
  factorFor(row) {
    const g = this.groups[groupOf(row.manufacturer)];
    if (!g) return this.f * this.makeFactor(row) * this.modelFactor(row) * this.trimFactor(row) * this.ageFactor(row) * this.newFactor(row) * this.mileageFactor(row) * this.stateFactor(row);
    const sg = this.segments[segmentOf(row.type)];
    return this.f * (g.factor > 0 ? g.factor : 1) * (sg?.factor > 0 ? sg.factor : 1) * this.makeFactor(row) * this.modelFactor(row) * this.trimFactor(row) * this.ageFactor(row) * this.newFactor(row) * this.mileageFactor(row) * this.stateFactor(row);
  }

  // The same car with one detail changed, re-priced (today's market). Model scenarios, not causal effects.
  whatIf(inputs) {
    const base = this.row(inputs);
    const mode = this.mode(base);
    if (mode === "none") return [];
    const fm = this.factorFor(base);
    const now = this.predictRow(base, mode) * fm;
    const odo = Number(inputs.odometer) || 0;
    const cond = String(inputs.condition || "").toLowerCase();
    const titleNow = String(inputs.title_status || "clean").toLowerCase();
    const cases = [];
    if (odo >= 25000) cases.push(["20,000 fewer miles", { odometer: odo - 20000 }]);
    cases.push(["20,000 more miles", { odometer: odo + 20000 }]);
    if (cond !== "excellent" && cond !== "like new") cases.push(["Excellent condition", { condition: "excellent" }]);
    if (cond !== "fair") cases.push(["Fair condition", { condition: "fair" }]);
    if (titleNow === "clean") cases.push(["Rebuilt title", { title_status: "rebuilt" }]);
    else cases.push(["Clean title", { title_status: "clean" }]);
    return cases.map(([label, change]) => {
      const row = this.row({ ...inputs, ...change });
      const m = this.mode(row);
      const v = m === "none" ? null : this.predictRow(row, m) * fm;
      return { label, value: v == null ? null : Math.round(v), change: v == null ? null : Math.round(v - now) };
    });
  }

  // which error band: predicted-price fifth, within a segment (model/train.py): 0 newer cars with a
  // known new price, 1 newer without, 2 over 15 years old
  bandIndex(logPred, row) {
    const i = this.meta.band_edges.filter((e) => logPred > e).length;
    if (!this.meta.band_segments || !row) return i;
    const seg = row.age > 15 ? 2 : Number.isNaN(row.log_msrp) || row.log_msrp == null ? 1 : 0;
    return seg * 5 + i;
  }

  // quantiles of log(price / estimate) for cars like this one (deal labels, price guide)
  spread(logPred, mode, row) {
    const sp = this.meta.spread;
    if (!sp) return undefined;
    if (mode === "retention") return sp.unseen;
    return sp.bands[this.bandIndex(logPred, row)];
  }

  spreadForRow(row) {
    const mode = this.mode(row);
    return mode === "none" ? undefined : this.spread(this.logPredict(row, mode), mode, row);
  }

  rangePctForRow(row) {
    return this.mode(row) === "retention" && !this.brandMeasured(row) ? [0.05, 0.95] : [0.1, 0.9];
  }

  // null, or why this car is flagged plus how the model did on current ads of flagged cars and, if we saw
  // ads for this model year, what they asked
  collector(inputs) {
    const hit = collectorCheck(inputs.manufacturer, inputs.model, inputs.trim);
    if (!hit) return null;
    const cc = this.market?.collector_check;
    // the same trim when we saw 3+ ads of it, else the whole model year (mixed trims)
    const trim = String(inputs.trim || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    const base = `${hit.key}|${Number(inputs.year)}`;
    const byTrim = trim && cc?.snapshots?.[`${base}|${trim}`];
    const snap = byTrim ? { ...byTrim, trim: inputs.trim } : cc?.snapshots?.[base] || null;
    return { ...hit, snapshot: snap, as_of: cc?.as_of || null, test: cc?.test?.flagged || null, test_source: cc?.test?.source || null };
  }

  predictRow(row, mode) {
    return Math.expm1(this.logPredict(row, mode));
  }

  estimate(inputs, yearsAhead = 5) {
    const row = this.row(inputs);
    const mode = this.mode(row);
    if (mode === "none")
      throw new NeedsNewPrice(
        "We don't have listings of this make or its price when new, so there's nothing to base an estimate on. Add the car's original MSRP under More details and we'll estimate it from that.",
      );
    const np = newPriceFor(inputs, this.newPrices);
    const logPred = this.logPredict(row, mode);
    const band = this.band(logPred, mode, row);
    // the model speaks 2021 Craigslist prices; the market factor moves them to today's level
    const f = this.factorFor(row);
    const grp = this.groups[groupOf(row.manufacturer)];
    const seg = grp ? this.segments[segmentOf(row.type)] : null;
    const mk = this.makeFactor(row);
    const mdl = this.modelFactorFor(row);
    const age = this.ageFactor(row);
    const nf = this.newFactor(row);
    const mf = this.mileageFactor(row);
    const sf = this.stateFactor(row);
    const value = Math.expm1(logPred) * f;
    // Today's price also carries the doubt about this model's own move since 2021 (see widen). The 2021
    // error band is widened around its middle by sqrt(1 + (sd / band sigma)^2), and so is the spread the
    // deal labels and price guide use, so the three stay consistent.
    // A model whose dealer ads scatter more than most within one search (heavy-duty pickups: diesel or gas,
    // work truck or King Ranch) gets its range widened by its measured spread (model/model_calibrate.mjs).
    // Older model years (market.age_factor) also carry an extra sd, added in quadrature: their asking prices
    // scatter more (the sixteenth fresh test, model/sixteenth_check.mjs, rule 2).
    const ageSd = age !== 1 ? this.market.age_factor.extra_sd ?? 0 : 0;
    // and so do the newest ones (market.new_factor.extra_sd, set by the twentieth to twenty-second tests'
    // rules): less for a model with its own newest-years correction (the twenty-second test, on such models),
    // more for one without (extra_sd_without_newer: the twentieth and twenty-first tests, on such models)
    const nfac = this.market?.new_factor;
    const newSd = this.isNewest(row) ? (mdl?.newer_from ? nfac.extra_sd : nfac.extra_sd_without_newer ?? nfac.extra_sd) ?? 0 : 0;
    // and the model years just before those (market.new_factor.mid: 2022-23), if a test's rule gives them one
    // (model/twentyfourth_check.mjs, rule 1); none until one does
    const midSd = !this.isNewest(row) && nfac?.mid?.from && currentYear() - row.age >= nfac.mid.from ? nfac.mid.extra_sd ?? 0 : 0;
    // and the last model years the 2021 listings had (market.recent_range: 2020-21), if a test's rule gives
    // them one (model/twentyninth_check.mjs, rule 1); none until one does
    const rr = this.market?.recent_range, my = currentYear() - row.age;
    const recentSd = rr?.extra_sd && my >= rr.from && my <= rr.until ? rr.extra_sd : 0;
    const baseSd = mdl?.range_sd ?? this.market?.factor_sd;
    const k = this.widen(band, (ageSd || newSd || midSd || recentSd) && baseSd ? Math.hypot(baseSd, ageSd, newSd, midSd, recentSd) : baseSd) * (mdl?.spread > 1 ? mdl.spread : 1);
    const w = (q, mid) => mid + (q - mid) * k;
    const bmid = (band.q10 + band.q90) / 2;
    const result = {
      estimate: Math.round(value),
      low: Math.round(Math.expm1(logPred + w(band.q10, bmid)) * f),
      high: Math.round(Math.expm1(logPred + w(band.q90, bmid)) * f),
      row: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number.isNaN(v) ? null : v])),
      factors: this.factors(row, mode).map((x, i) => (i === 0 ? { baseline: Math.round(x.baseline * f) } : x)),
      curve: this.valueCurve(inputs, row, yearsAhead, mode).map((p) => ({ ...p, value: Math.round(p.value * f), raw_value: Math.round(p.raw_value * f) })),
      market: this.market && { factor: f, index_factor: this.f, group: grp ? { label: grp.label, factor: grp.factor } : null, segment: seg ? { label: seg.label, factor: seg.factor } : null, make: mk !== 1 ? { factor: mk, models: this.makeFactors[row.manufacturer].models } : null, model: mdl && mdl.factor !== 1 ? { factor: mdl.factor, ads: mdl.ads, pages: mdl.pages, ...(mdl.newer_from ? { newer_from: mdl.newer_from } : {}) } : null, age: age !== 1 ? { factor: age, before: this.market.age_factor.before } : null, newest: nf !== 1 ? { factor: nf, from: this.market.new_factor.from } : null, mileage: mf !== 1 ? { factor: mf, from_miles: this.market.mileage_factor.from_miles } : null, state: sf !== 1 ? { factor: sf, state: row.state } : null, as_of: this.market.as_of, index_listings: this.market.index_listings, index_now: this.market.index_now, pasted_band: this.market.pasted_band ?? null, paste: this.market.paste ?? null },
      mode,
      // how much data stands behind this estimate: listings of this model in the training data
      support: (() => {
        const n = mode === "retention" ? 0 : this.meta.models_by_make[row.manufacturer]?.[row.model] ?? 0;
        let level = mode === "retention" || row.model === "other" ? "rough" : n >= 200 ? "high" : n >= 30 ? "medium" : "low";
        if (level === "high" && Number(inputs.year) > (this.meta.reference_year ?? 2021)) level = "medium"; // newer than our listings
        // a reborn nameplate (market.reborn: a 2021+ Trailblazer): the listings under its name are partly of a
        // different car, so they count for less
        const shared = mode !== "retention" && row.model !== "other" && !!this.correctionKey(row)?.includes("@");
        if (shared && level === "high") level = "medium";
        // why it's rough: priced from its new price alone, or a model the 2021 listings don't have at all
        return { level, listings: n, ...(level === "rough" ? { why: mode === "retention" ? "new_price" : "unknown_model" } : {}), ...(shared ? { shared_name: true } : {}) };
      })(),
      // dealer-ad estimate -> what selling it yourself or trading it in usually brings (Edmunds ratios);
      // only where the estimate is pitched at a dealer ad (makes in the present-day groups)
      seller:
        grp && this.market?.seller
          ? { private: Math.round(value * this.market.seller.private), trade_in: Math.round(value * this.market.seller.trade_in), rows: this.market.seller.rows }
          : null,
      new_price: np && { price: np.price, year: np.year, gap: np.gap, source: np.source, kept: Math.round((value / np.price) * 1000) / 10 },
      model_version: this.meta.version,
      notes: [
        this.market
          ? `Prices come from ${this.market.listings_months} Craigslist listings, moved to today's market: ${pct(this.f)} for the Manheim used-car index (${this.market.as_of})${grp ? `, then ${pct(grp.factor)} for ${grp.label} brands${seg ? ` and ${pct(seg.factor)} for ${seg.label}` : ""}, from a check against Edmunds' average dealer list prices` : ""}${mk !== 1 ? `, then ${pct(mk)} for ${makeLabel(row.manufacturer)} itself, from how its models have priced against dealer ads` : ""}${mdl && mdl.factor !== 1 ? `, then ${pct(mdl.factor)} for this model${mdl.newer_from ? `'s ${mdl.newer_from} and newer model years` : ""}, from ${mdl.ads ? `${mdl.ads} of its dealer ads we priced` : "dealer prices we checked"} (${this.market.model_calibration?.viewed || "late 2026"})` : ""}${age !== 1 ? `, then ${pct(age)} for a model year before ${this.market.age_factor.before}, from how older cars priced against dealer ads (${this.market.age_factor.viewed || "late 2026"})` : ""}${nf !== 1 ? `, then ${pct(nf)} for a model year from ${this.market.new_factor.from} on, from how the newest cars priced against dealer ads (${this.market.new_factor.viewed || "late 2026"})` : ""}${mf !== 1 ? `, then ${pct(mf)} for ${Math.round(Number(row.odometer) || 0).toLocaleString()} miles, from how cars past ${Math.round(this.market.mileage_factor.from_miles / 1000)}k miles priced against dealer ads (${this.market.mileage_factor.viewed || "late 2026"})` : ""}${sf !== 1 ? `, then ${pct(sf)} for cars in ${row.state.toUpperCase()}, from how cars there priced against dealer ads (${this.market.state_factors.viewed || "late 2026"})` : ""}. Private sales and trade-ins usually come in lower. Treat it as an estimate, not a quote.`
          : "Prices come from 2021 Craigslist listings, so treat this as a relative estimate rather than today's exact market price.",
        this.market?.factor_sd
          ? `The range is built to hold 80% of today's asking prices for cars like this: our 2021 range, widened because one model's prices can sit well above or below where we put them${mdl?.range_sd != null && mdl.range_sd < (this.market.factor_sd ?? 0) ? ", a little less for this model since we've already checked it against today's dealer ads" : ""} (About shows how that held up on fresh dealer ads)${mdl?.spread > 1.05 ? `, and widened ${Math.round((mdl.spread - 1) * 100)}% more for this model, whose dealer ads spread out more than most` : ""}${ageSd ? `, and wider again for a model year before ${this.market.age_factor.before}, since older cars' asking prices scatter more` : ""}${newSd ? `, and wider again for a model year from ${this.market.new_factor.from} on, since the newest cars' asking prices scattered more than our range allowed` : ""}${midSd ? `, and wider again for a model year from ${this.market.new_factor.mid.from} to ${this.market.new_factor.from - 1}, whose asking prices scattered more than our range allowed` : ""}${recentSd ? `, and wider again for a model year from ${rr.from} to ${rr.until}, whose asking prices scattered more than our range allowed` : ""}. Pasting a few of today's ads for your model narrows it the most.`
          : "The range covers 80% of real prices for similar cars in our validation data.",
      ],
    };
    if (mode === "retention") {
      const h = this.meta.special_metrics?.new_80k?.hidden;
      result.notes.unshift(
        `We have few or no listings of this model, so this estimate starts from its price when new (${money(np.price)}) and how much of their new price similar cars kept at this age and mileage.` +
          (h ? ` Treat it as rough: tested this way on cars that cost $80k+ new, it was off by a median of ${Math.round(h.mape_med)}%.` : ""),
      );
      const off = this.brandOffset(row);
      const n = this.meta.brand_offsets?.listings?.[row.manufacturer] ?? 0;
      if (off && n) result.notes.push(`Adjusted ${off > 0 ? "up" : "down"} ${Math.round(Math.abs(Math.exp(off) - 1) * 100)}% for how this brand holds value, measured on ${n} real listings.`);
      else if (off) result.notes.push(`Adjusted ${off > 0 ? "up" : "down"} ${Math.round(Math.abs(Math.exp(off) - 1) * 100)}% using how Ferrari and Aston Martin listings hold value, since we have no listings of this make.`);
      result.notes.push("Some collectible exotics hold or gain value, which this model can't know about.");
    } else if (row.model === "other") result.notes.push("This model was rare in the data, so it was estimated with the other rare models of this make.");
    if (np && np.source === "data" && np.gap > 0) result.notes.push(`Price when new is the ${np.year} base price (the closest year we have).`);
    if (np && np.source === "you") result.notes.push("Uses the price when new that you entered.");
    const ref = this.meta.reference_year ?? 2021;
    if (Number(inputs.year) > ref)
      result.notes.unshift(
        `Our listings are from ${ref}, so no ${inputs.year} cars are in them. This prices it like a ${ref} listing of a car the same age with the same miles, which misses redesigns and price changes since then.`,
      );
    const raw = this.spread(logPred, mode, row);
    const qs = this.meta.spread?.qs || [];
    const smid = raw ? raw[qs.indexOf(0.5)] ?? 0 : 0;
    const spread = raw && k !== 1 ? raw.map((q) => w(q, smid)) : raw;
    result.spread = spread;
    // same percentiles as the range above: 5th-95th for makes priced without a brand correction
    result.range_pct = mode === "retention" && !this.brandMeasured(row) ? [0.05, 0.95] : [0.1, 0.9];
    // collector and exotic cars: today's asks run far above what the 2021 data says (model/collector_check.mjs),
    // so no deal label, and the result says so up front with what current ads for it asked, when we saw some
    const col = this.collector(inputs);
    if (col) {
      result.collector = col;
      // the 80% range and the depreciation curve are about ordinary cars; say what they are for this one
      result.notes = result.notes.filter((n) => !n.startsWith("The range "));
      result.notes.push("The range shown is the model's usual 80% range for its own figure. For collector and exotic cars it hasn't held: on current ads most asking prices were above it.");
      result.support = { ...result.support, level: "collector" };
      result.seller = null;
    } else if (inputs.asking_price) result.deal = dealTier(Number(inputs.asking_price), value, spread, result.range_pct);
    result.what_if = this.whatIf(inputs);
    return result;
  }

  // SHAP values (exact TreeSHAP). The model predicts log price, so exp(shap) - 1 is a % effect.
  factors(row, mode = "main", top = 6) {
    const n = this.model.features.length;
    let s = new Array(n).fill(0);
    let base = 0;
    const iM = this.model.features.indexOf("log_msrp");
    // SHAP is additive, so a blend of two models explains as the same blend of their SHAP values.
    // The new-price offset of the retention model counts toward "Price when new", centered on
    // the average new price so the baseline stays a typical car.
    if (mode !== "retention") {
      const sm = shap(this.model, row);
      const k = mode === "blend" ? 1 - this.blendWeight(row) : 1;
      s = s.map((v, i) => v + k * sm[i]);
      base += k * this.base;
    }
    if (mode === "retention" || mode === "blend") {
      const sr = shap(this.ret, row);
      const k = mode === "blend" ? this.blendWeight(row) : 1;
      // by name: the retention model may use fewer features than the main one
      this.ret.features.forEach((f, j) => (s[this.model.features.indexOf(f)] += k * sr[j]));
      s[iM] += k * (row.log_msrp - this.mu);
      base += k * (this.baseRet + this.mu);
      if (mode === "retention") s[this.model.features.indexOf("manufacturer")] += this.brandOffset(row);
    }
    // the model-family features (first one or two words of the model name) count toward "Model"
    const iModel = this.model.features.indexOf("model");
    for (const f of ["model1", "model2"]) {
      const i = this.model.features.indexOf(f);
      if (i >= 0) [s[iModel], s[i]] = [s[iModel] + s[i], 0];
    }
    const items = [];
    this.model.features.forEach((f, i) => {
      if (Math.abs(s[i]) < 1e-4) return;
      const v = row[f];
      let shown;
      if (f === "odometer") shown = `${Math.round(v).toLocaleString()} mi`;
      else if (f === "miles_per_year") shown = Number.isNaN(v) ? "over 50,000 mi/yr" : `${Math.round(v).toLocaleString()} mi/yr`;
      else if (f === "age") shown = `${Math.round(v)} years`;
      else if (typeof v === "number" && Number.isNaN(v)) shown = "unknown";
      else if (f === "cylinders") shown = String(Math.round(v));
      else if (f === "log_msrp") shown = money(Math.exp(v));
      else if (f === "msrp_gap") shown = v === 0 ? "same year" : `${Math.round(v)} yr off`;
      else shown = String(v);
      items.push({ feature: f, label: PRETTY[f] || f, value: shown, shap: s[i], pct_effect: Math.round((Math.exp(s[i]) - 1) * 1000) / 10 });
    });
    items.sort((a, b) => Math.abs(b.shap) - Math.abs(a.shap));
    return [{ baseline: Math.round(Math.expm1(base)) }, ...items.slice(0, top)];
  }

  // Today's value and the value `years` from now at `mpy` miles a year (today's market), for the
  // ownership-cost estimate.
  futureValue(inputs, years = 5, mpy = null) {
    const row = this.row(inputs);
    const mode = this.mode(row);
    if (mode === "none") return null;
    const curve = this.valueCurve({ ...inputs, ...(mpy != null && mpy >= 0 ? { miles_per_year_future: mpy } : {}) }, row, years, mode);
    const i = curve.findIndex((p) => p.age === row.age);
    const end = curve[curve.length - 1];
    const f = this.factorFor(row);
    return { now: Math.round(curve[i].value * f), end: Math.round(end.value * f), years, miles_per_year: Math.round((end.odometer - curve[i].odometer) / years) };
  }

  // Value from new to `yearsAhead` years from now. Past mileage scales back linearly; future
  // mileage adds the owner's own miles per year (or the model's typical rate if the car is new).
  valueCurve(inputs, row, yearsAhead = 5, mode = this.mode(row)) {
    const now = currentYear();
    const year = Number(inputs.year);
    const ageNow = row.age;
    const odoNow = row.odometer;
    let mpy = ageNow >= 1 ? odoNow / ageNow : null;
    if (!mpy) mpy = (this.meta.defaults[`${row.manufacturer}|${row.model}`] || {}).mpy || DEFAULT_MILES_PER_YEAR;
    const futureMpy = inputs.miles_per_year_future != null && inputs.miles_per_year_future !== "" ? Number(inputs.miles_per_year_future) : mpy;
    const points = [];
    for (let age = 0; age <= ageNow + yearsAhead; age++) {
      let odo = age <= ageNow ? (ageNow ? odoNow * (age / ageNow) : odoNow) : odoNow + futureMpy * (age - ageNow);
      odo = Math.min(odo, 400000);
      const m = odo / Math.max(age, 1);
      const r = { ...row, age, odometer: odo, miles_per_year: m > 50000 ? NaN : m }; // blank above 50k/yr, as in training
      points.push({ calendar_year: year + age, age, odometer: Math.round(odo), raw: this.predictRow(r, mode) });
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
