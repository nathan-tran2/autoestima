// Loads the price models off the main thread (~4 MB of binary trees, ~0.5 s of SHAP per estimate).
import { dealTier } from "./features.js";
import { Estimator } from "./estimator.js";
import { decodeTrees, gunzip, joinParts } from "./binary.js";

let ready = null;

function load(base) {
  if (!ready)
    ready = (async () => {
      const get = (f) => fetch(`${base}data/${f}?v=${__DATA_VERSION__}`).then((r) => {
        if (!r.ok) throw new Error(`Couldn't load ${f}`);
        return r.json();
      });
      // trees come as compact binary files (model/binary.py); the JSON has features and categories
      const part = (f) => fetch(`${base}data/${f}?v=${__DATA_VERSION__}`).then((r) => {
        if (!r.ok) throw new Error(`Couldn't load ${f}`);
        return r.arrayBuffer();
      });
      const bin = async (files) => gunzip(joinParts(await Promise.all([].concat(files).map(part)))); // gzipped, split in ~3 MB parts
      const [index, meta, retention, msrp] = await Promise.all([get("model.json"), get("meta.json"), get("retention.json"), get("msrp.json")]);
      const [mainBin, retBin] = await Promise.all([bin(index.bin), bin(retention.bin)]);
      const market = await get("market_live.json").catch(() => null); // optional: 2021 -> today's market level (the engine's part of market.json, model/build_market_live.mjs)
      return new Estimator({ ...index, trees: decodeTrees(mainBin) }, meta, { ...retention, trees: decodeTrees(retBin) }, msrp, market);
    })();
  return ready;
}

self.onmessage = async (e) => {
  const { id, type, base, payload } = e.data;
  try {
    const est = await load(base);
    let out;
    if (type === "warm") out = true;
    else if (type === "estimate") out = est.estimate(payload.inputs, payload.yearsAhead || 5);
    else if (type === "new-price") out = est.newPrices?.lookup(payload.make, payload.model, Number(payload.year)) || null;
    else if (type === "score") {
      // a new listing: estimate + deal tier
      const row = est.row(payload.inputs);
      const value = est.predictRow(row) * est.factorFor(row); // today's market, like the asking price
      // no deal label for collector and exotic cars (src/engine/collector.js)
      const col = est.collector(payload.inputs);
      out = { row, estimate: Math.round(value), ...(col ? { tier: null, ratio: null, collector: col } : dealTier(payload.price, value, est.spreadForRow(row), est.rangePctForRow(row))) };
    } else if (type === "future-value") {
      out = est.futureValue(payload.inputs, payload.years || 5, payload.mpy ?? null);
    } else if (type === "values") {
      // several cars at once (recent listings the visitor pasted): today's-market values, no SHAP
      out = payload.inputs.map((inp) => {
        try {
          const row = est.row(inp);
          const mode = est.mode(row);
          return mode === "none" ? null : Math.round(est.predictRow(row, mode) * est.factorFor(row));
        } catch {
          return null;
        }
      });
    } else throw new Error(`unknown request ${type}`);
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
