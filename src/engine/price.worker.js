// Loads the price model off the main thread (12 MB of trees, ~0.5 s of SHAP per estimate).
import { dealTier } from "./features.js";
import { Estimator } from "./estimator.js";

let ready = null;

function load(base) {
  if (!ready)
    ready = (async () => {
      const get = (f) => fetch(`${base}data/${f}`).then((r) => {
        if (!r.ok) throw new Error(`Couldn't load ${f}`);
        return r.json();
      });
      // the trees are split into a few files so each stays small
      const [index, meta, retention, msrp] = await Promise.all([get("model.json"), get("meta.json"), get("retention.json"), get("msrp.json")]);
      const parts = await Promise.all(Array.from({ length: index.parts }, (_, i) => get(`model-${i}.json`)));
      return new Estimator({ ...index, trees: parts.flatMap((p) => p.trees) }, meta, retention, msrp);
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
      const value = est.predictRow(row);
      out = { row, estimate: Math.round(value), ...dealTier(payload.price, value) };
    } else throw new Error(`unknown request ${type}`);
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
