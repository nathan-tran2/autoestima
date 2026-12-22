import { useEffect, useState } from "react";
import { splitAds } from "../lib/splitAds.js";
import { pastePull, pastedRange, pastedValue } from "../lib/paste.js";
import { api, load, makeName, modelName, money } from "../lib/api";

// Searches for this model year on the big used-car sites, so today's ads are one click away.
// Only make, model and year go into the links. Slugs follow each site's URL style
// (cars.com: mercedes_benz-c_class; Autotrader and Edmunds: mercedes-benz/c-class).
const FULL = { "chevrolet|silverado": "silverado 1500", "gmc|sierra": "sierra 1500", "ram|pickup": "1500" };
export function marketLinks(car) {
  const y = Number(car.year);
  if (!car.manufacturer || !car.model || !y) return [];
  const make = makeName(car.manufacturer);
  const model = FULL[`${car.manufacturer}|${String(car.model).toLowerCase()}`] || modelName(car.model);
  const u = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const h = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return [
    { name: "Cars.com", url: `https://www.cars.com/shopping/results/?stock_type=used&makes[]=${u(make)}&models[]=${u(make)}-${u(model)}&year_min=${y}&year_max=${y}` },
    { name: "Autotrader", url: `https://www.autotrader.com/cars-for-sale/used-cars/${y}/${h(make)}/${h(model)}` },
    { name: "Edmunds", url: `https://www.edmunds.com/inventory/srp.html?inventorytype=used&make=${h(make)}&model=${h(make)}%7C${h(model)}&year=${y}-${y}` },
  ];
}

function MarketLinks({ car }) {
  const links = marketLinks(car);
  if (!links.length) return null;
  return (
    <p className="rc-links small">
      <b>Today's ads for a {car.year} {makeName(car.manufacturer)} {modelName(car.model)}:</b>{" "}
      {links.map((l, i) => (
        <span key={l.name}>
          {i > 0 && " · "}
          <a href={l.url} target="_blank" rel="noopener noreferrer">
            {l.name} ↗
          </a>
        </span>
      ))}
    </p>
  );
}

// "Paste recent listings": a second, separate estimate from what similar cars are listed for now.
// Each pasted ad is priced by the model with its own year, miles and trim; the ratio of its asking
// price to that estimate says how far today's market sits from our 2021-based model for this kind of
// car. For an everyday car the estimate moves part of the way toward that median ratio, n / (n + n0) of it
// with n ads (market.paste.n0, model/model_calibrate.mjs: fit on the spent fresh tests, where going all the
// way did worse than going part way, because a few asking prices are noisy and our estimate is often close).
// For a collector car it goes all the way: there the ads are the better guide.
// the same model, or one name extending the other ("911" and "911 Carrera"), not "Grand Cherokee" vs "Grand Wagoneer"
const sameModel = (a, b) => {
  const x = String(a).toLowerCase().trim(), y = String(b).toLowerCase().trim();
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
};
// one line per ad, including text copied straight from a Cars.com or Autotrader results page
const split = (text) => splitAds(text, 20);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export default function RecentComps({ car, estimate, collector = false, band = null, rangeHalf = null }) {
  const [open, setOpen] = useState(false);
  // all the unpicked fresh tests together (market.fresh_pooled, model/fresh_pooled.mjs), for the note below
  const [pooled, setPooled] = useState(null);
  useEffect(() => {
    load("market_live").then((m) => setPooled(m?.fresh_pooled || null)).catch(() => {});
  }, []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const [msg, setMsg] = useState("");

  async function run() {
    setBusy(true);
    setMsg("");
    setOut(null);
    try {
      const ads = [];
      const skipped = []; // { text, why } so people can see what we didn't use
      const seen = new Set();
      for (const t of split(text)) {
        const p = await api("/parse-listing", { method: "POST", body: { text: t } });
        // an ad counts only if it states its own price, model year and mileage, and isn't another
        // make or model; nothing is filled in from the car being valued
        const missing = [!p.asking && "price", !p.year && "year", !p.odometer && "mileage"].filter(Boolean);
        const other = (p.manufacturer && p.manufacturer !== car.manufacturer) || (p.model && car.model && !sameModel(p.model, car.model));
        const key = `${p.year}|${p.odometer}|${p.asking}`;
        if (missing.length) skipped.push({ text: t, why: `no ${missing.join(" or ")} found` });
        else if (other) skipped.push({ text: t, why: "a different make or model" });
        else if (seen.has(key)) skipped.push({ text: t, why: "the same ad twice" });
        if (missing.length || other || seen.has(key)) continue;
        seen.add(key);
        ads.push({
          text: t,
          price: Number(p.asking),
          inputs: { ...car, ...(p.model && car.model && p.model.length > String(car.model).length && sameModel(p.model, car.model) ? { model: p.model } : {}), year: p.year, odometer: p.odometer, trim: p.trim || "", title_status: p.title_status || "clean", condition: p.condition || "unknown", state: p.state || car.state, asking_price: undefined }, // only the state is assumed (pasted ads are usually local)
          year: p.year,
          odometer: p.odometer,
        });
      }
      if (ads.length < 2) {
        setMsg(
          (ads.length ? "Found one usable ad. " : "Couldn't find usable ads in that text. ") +
            "Each ad needs its own price, model year and mileage (e.g. \"2019 Camry SE, 52k miles, $18,900\"), one per line, or a copied Cars.com or Autotrader results page, and at least two to compare."
        );
        return;
      }
      const values = await api("/values", { method: "POST", body: { cars: ads.map((a) => a.inputs) } });
      const rows = [];
      ads.forEach((a, i) => {
        const ratio = values[i] ? a.price / values[i] : null;
        if (!ratio) return skipped.push({ text: a.text, why: "our model couldn't price it" });
        // a ratio this far out is often a misread price, but it can also be the market disagreeing with the
        // model, so these ads are listed and left out by default rather than dropped: one click puts them
        // back. Collector and exotic cars really do ask 2-4x the model's 2021-based figure
        // (model/collector_check.mjs), so their window is wider.
        const far = !(ratio > 0.4 && ratio < (collector ? 6 : 2.5));
        rows.push({ ...a, model_value: values[i], ratio, id: i, off: far, far });
      });
      setOut({ rows, skipped });
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  // leave an ad out (or put it back) and the number updates
  const toggle = (id) => setOut((o) => ({ ...o, rows: o.rows.map((r) => (r.id === id ? { ...r, off: !r.off } : r)) }));
  const used = out ? out.rows.filter((r) => !r.off) : [];
  const ratio = used.length >= 2 ? median(used.map((r) => r.ratio)) : null;
  const pull = pastePull(used.length, band?.n0, collector);
  const value = ratio ? Math.round(pastedValue(estimate, ratio, pull) / 50) * 50 : null;
  // a likely range around the ads-based number, from how far asking prices sat from it in the fresh tests
  // with 3 ads pasted (market.paste, model/model_calibrate.mjs; before Dec 21, market.pasted_band from
  // model/range_calibrate.mjs); with fewer ads it would be wider
  // scaled to this car's own likely range when market.paste.k is set (k times its half-width); the fourteenth
  // fresh test's planned rule took k back out, so today it's the fixed market.paste.q10 / q90
  const pr = used.length >= 3 && !collector ? pastedRange(value, band, rangeHalf) : null;
  const bandRange = pr ? pr.map((x) => Math.round(x / 50) * 50) : null;
  const middleAsk = used.length >= 2 ? Math.round(median(used.map((r) => r.price)) / 50) * 50 : null;

  if (!open)
    return (
      <div className="recent-comps closed">
        <MarketLinks car={car} />
        <button type="button" className="link" onClick={() => setOpen(true)}>
          {collector ? "Then paste a few of those ads here to see what this trim asks today →" : "Then paste a few of those ads here to check our estimate against today's market →"}
        </button>
        {!collector && (
          <p className="muted small">
            {pooled?.pasted?.ads
              ? `Worth the minute: on ${pooled.pasted.ads.toLocaleString()} fresh dealer ads across ${Object.keys(pooled.tests || {}).length} tests, our estimate alone missed by a typical ${pooled.pasted.before.toFixed(1)}%, and by ${pooled.pasted.after.toFixed(1)}% once scaled by 3 other ads for the same model.`
              : "Worth the minute: on fresh dealer ads, scaling our estimate by 3 other ads for the same model cut the typical miss."}{" "}
            It helps most when we're off for a whole model (in one test, 17% down to 9%); when we're already close, it can add a little noise.
          </p>
        )}
      </div>
    );
  return (
    <div className="recent-comps">
      <MarketLinks car={car} />
      <label>
        <span>Recent ads for this model: one per line, or copy a Cars.com or Autotrader results page and paste it all</span>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"2019 Camry SE, 52k miles, $18,900\n2018 Camry LE 61,000 mi $16,500\n2019 Camry XSE, 40k miles, asking $21,000"} />
      </label>
      <div className="row gap wrap">
        <button type="button" className="btn btn-line btn-sm" onClick={run} disabled={busy || !text.trim()}>
          {busy ? "Comparing…" : "Compare"}
        </button>
        <button type="button" className="link small" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {msg && <p className="hint">{msg}</p>}
      {out && (
        <>
          <div className="rc-summary">
            <div>
              <div className="label">
                {pull < 1 ? "With" : "From"} {used.length === out.rows.length ? `these ${used.length}` : `${used.length} of ${out.rows.length}`} ads
              </div>
              <div className="num-lg">{value ? money(value) : "—"}</div>
              {bandRange && (
                <div className="muted small">
                  usually {money(bandRange[0])} to {money(bandRange[1])}
                </div>
              )}
              {value && band && used.length === 2 && !collector && <div className="muted small">add a third ad for a likely range</div>}
            </div>
            {collector && (
              <div>
                <div className="label">Middle asking price</div>
                <div className="num-lg">{middleAsk ? money(middleAsk) : "—"}</div>
              </div>
            )}
            <div>
              <div className="label">Our model</div>
              <div className="num-lg">{money(Math.round(estimate / 50) * 50)}</div>
            </div>
            <p className="muted small">
              {!ratio
                ? "Keep at least two ads to compare."
                : Math.abs(ratio - 1) < 0.03
                  ? "These ads are priced about where our model expects, after adjusting each for its year, miles and trim."
                  : `These ads are priced ${Math.round(Math.abs(ratio - 1) * 100)}% ${ratio > 1 ? "above" : "below"} what our model expects for them, after adjusting each for its year, miles and trim. The middle ad sets the number, so one odd price doesn't swing it.${pull < 1 ? ` With ${used.length} ads we go ${Math.round(pull * 100)}% of the way toward them, more with more ads: in our tests that beat going all the way, since a few asking prices are noisy.` : ""}`}{" "}
              {collector
                ? "For a collector or exotic car, go by these ads rather than our model's figure, and above all by ads for your car's own trim and model year (the middle asking price is just those asks, with no adjusting). Still, asking prices aren't sale prices, and a few ads are a small sample."
                : "Asking prices aren't sale prices, and a few ads are a small sample, so treat this as a check on our estimate, not a replacement."}
            </p>
          </div>
          <p className="muted small">Check how we read each ad. Leave out any we got wrong or that isn't like your car, and the number above updates.</p>
          <ul className="rc-list">
            {out.rows.map((r) => (
              <li key={r.id} className={r.off ? "off" : ""}>
                <span className="rc-text">
                  {r.year} · {Number(r.odometer).toLocaleString()} mi{r.inputs.trim ? ` · ${r.inputs.trim}` : ""} · {money(r.price)}
                  <span className="muted small"> from "{r.text.length > 60 ? `${r.text.slice(0, 60)}…` : r.text}"</span>
                  {r.far && <span className="rc-far small"> Far from what our model expects, so left out until you check it's read right.</span>}
                </span>
                <span className="rc-right">
                  <span className="muted small">{money(Math.round(r.model_value / 50) * 50)} expected</span>
                  <button type="button" className="link small" onClick={() => toggle(r.id)} aria-pressed={r.off}>
                    {r.off ? "Use it" : "Leave out"}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {out.skipped.length > 0 && (
            <details className="rc-skipped">
              <summary className="muted small">
                Skipped {out.skipped.length} line{out.skipped.length === 1 ? "" : "s"}: why
              </summary>
              <ul>
                {out.skipped.map((k, i) => (
                  <li key={i} className="muted small">
                    {k.why}: "{k.text.length > 70 ? `${k.text.slice(0, 70)}…` : k.text}"
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
