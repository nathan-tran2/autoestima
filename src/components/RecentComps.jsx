import { useState } from "react";
import { api, money } from "../lib/api";

// "Paste recent listings": a second, separate estimate from what similar cars are listed for now.
// Each pasted ad is priced by the model with its own year, miles and trim; the ratio of its asking
// price to that estimate says how far today's market sits from our 2021-based model for this kind of
// car. The median ratio, applied to this car's estimate, is the comparables value. The two are shown
// side by side rather than blended, since we can't validate a blend.
const split = (text) => {
  const blocks = text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  return (blocks.length > 1 ? blocks : text.split(/\n/).map((s) => s.trim()).filter(Boolean)).slice(0, 12);
};
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export default function RecentComps({ car, estimate }) {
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
      for (const t of split(text)) {
        const p = await api("/parse-listing", { method: "POST", body: { text: t } });
        if (!p.asking) continue;
        // a pasted ad of another make or model isn't a comparable
        if (p.manufacturer && p.manufacturer !== car.manufacturer) continue;
        if (p.model && car.model && p.model.toLowerCase() !== String(car.model).toLowerCase()) continue;
        ads.push({
          text: t,
          price: Number(p.asking),
          inputs: { ...car, year: p.year || car.year, odometer: p.odometer || car.odometer, trim: p.trim || car.trim, title_status: p.title_status || car.title_status, condition: p.condition || car.condition, state: p.state || car.state, asking_price: undefined },
          year: p.year || car.year,
          odometer: p.odometer || null,
        });
      }
      if (ads.length < 2) {
        setMsg(ads.length ? "Found one ad with a price. Paste at least two of this model to compare." : "Couldn't find asking prices for this model in that text. Paste one ad per line or per paragraph, with a price in each.");
        return;
      }
      const values = await api("/values", { method: "POST", body: { cars: ads.map((a) => a.inputs) } });
      const rows = ads.map((a, i) => ({ ...a, model_value: values[i], ratio: values[i] ? a.price / values[i] : null })).filter((r) => r.ratio && r.ratio > 0.4 && r.ratio < 2.5);
      if (rows.length < 2) {
        setMsg("Those ads couldn't be compared with this car (prices far off our model's, or details missing).");
        return;
      }
      const ratio = median(rows.map((r) => r.ratio));
      setOut({ rows, ratio, value: Math.round((estimate * ratio) / 50) * 50 });
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button type="button" className="link" onClick={() => setOpen(true)}>
        Have recent listings of this model? Paste them to check our estimate against today's market →
      </button>
    );
  return (
    <div className="recent-comps">
      <label>
        <span>Recent ads for this model (one per line or paragraph, each with its price)</span>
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
              Asking prices aren't sale prices, and a few ads are a small sample, so treat this as a check on our estimate, not a replacement.
            </p>
          </div>
          <ul className="rc-list">
            {out.rows.map((r, i) => (
              <li key={i}>
                <span className="rc-text">{r.text.length > 90 ? `${r.text.slice(0, 90)}…` : r.text}</span>
                <span>
                  {money(r.price)} vs. {money(Math.round(r.model_value / 50) * 50)} expected
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
