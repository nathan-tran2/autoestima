import { useState } from "react";
import { splitAds } from "../lib/splitAds.js";
import { api, makeName, modelName, money } from "../lib/api";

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
// car. The median ratio, applied to this car's estimate, is the comparables value. The two are shown
// side by side rather than blended, since we can't validate a blend.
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

export default function RecentComps({ car, estimate, collector = false }) {
  const [open, setOpen] = useState(false);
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
      const seen = new Set();
      let skipped = 0;
      for (const t of split(text)) {
        const p = await api("/parse-listing", { method: "POST", body: { text: t } });
        // an ad counts only if it states its own price, model year and mileage, and isn't another
        // make or model; nothing is filled in from the car being valued
        const ok =
          p.asking && p.year && p.odometer &&
          (!p.manufacturer || p.manufacturer === car.manufacturer) &&
          (!p.model || !car.model || sameModel(p.model, car.model));
        const key = `${p.year}|${p.odometer}|${p.asking}`;
        if (!ok || seen.has(key)) {
          skipped++;
          continue;
        }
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
      const rows = ads.map((a, i) => ({ ...a, model_value: values[i], ratio: values[i] ? a.price / values[i] : null }))// a ratio this far out usually means a misread price; collector and exotic cars really do ask 2-4x the
      // model's 2021-based figure (model/collector_check.mjs), so they get a wider window
      .filter((r) => r.ratio && r.ratio > 0.4 && r.ratio < (collector ? 6 : 2.5));
      if (rows.length < 2) {
        setMsg("Those ads couldn't be compared with this car (prices far off our model's, or details missing).");
        return;
      }
      const ratio = median(rows.map((r) => r.ratio));
      setOut({ rows, ratio, value: Math.round((estimate * ratio) / 50) * 50, skipped: skipped + ads.length - rows.length });
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <div className="recent-comps closed">
        <MarketLinks car={car} />
        <button type="button" className="link" onClick={() => setOpen(true)}>
          Then paste a few of those ads here to check our estimate against today's market →
        </button>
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
              <div className="label">From these {out.rows.length} ads</div>
              <div className="num-lg">{money(out.value)}</div>
            </div>
            <div>
              <div className="label">Our model</div>
              <div className="num-lg">{money(Math.round(estimate / 50) * 50)}</div>
            </div>
            <p className="muted small">
              {Math.abs(out.ratio - 1) < 0.03
                ? "These ads are priced about where our model expects, after adjusting each for its year, miles and trim."
                : `These ads are priced ${Math.round(Math.abs(out.ratio - 1) * 100)}% ${out.ratio > 1 ? "above" : "below"} what our model expects for them, after adjusting each for its year, miles and trim. The middle ad sets the number, so one odd price doesn't swing it.`}{" "}
              {collector
                ? "For a collector or exotic car this is a better guide than our model's figure, as long as the ads match your car's trim. Still, asking prices aren't sale prices, and a few ads are a small sample."
                : "Asking prices aren't sale prices, and a few ads are a small sample, so treat this as a check on our estimate, not a replacement."}
            </p>
          </div>
          <ul className="rc-list">
            {out.rows.map((r, i) => (
              <li key={i}>
                <span className="rc-text">
                  Read as {r.year} · {Number(r.odometer).toLocaleString()} mi{r.inputs.trim ? ` · ${r.inputs.trim}` : ""}: "{r.text.length > 60 ? `${r.text.slice(0, 60)}…` : r.text}"
                </span>
                <span>
                  {money(r.price)} vs. {money(Math.round(r.model_value / 50) * 50)} expected
                </span>
              </li>
            ))}
          </ul>
          {out.skipped > 0 && <p className="muted small">Skipped {out.skipped} ad{out.skipped === 1 ? "" : "s"}: missing a price, year or mileage, another model, a duplicate, or priced too far from anything comparable.</p>}
        </>
      )}
    </div>
  );
}
