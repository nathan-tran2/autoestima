import { fmtDay } from "../engine/collector.js";
import { dealTier } from "../engine/features.js";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import CarForm, { cleanInputs } from "../components/CarForm";
import { DealTag, Display, Kicker } from "../components/ui";
import { api, getMeta, makeName, modelName, money } from "../lib/api";
import { shrinkPhoto } from "../lib/shrink";

// Post a car, Depop-style: photo first, we guess the car from it, you fill in the rest.
// rounded to $50, as the Value page shows it
const r50 = (x) => Math.round(x / 50) * 50;

export default function Sell({ user }) {
  const nav = useNavigate();
  const [meta, setMeta] = useState(null);
  const [car, setCar] = useState({ title_status: "clean", accident_history: "none" });
  const [price, setPrice] = useState("");
  const [desc, setDesc] = useState("");
  const [photo, setPhoto] = useState(null);
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [error, setError] = useState("");
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    getMeta().then(setMeta).catch((e) => setError(e.message));
  }, []);

  // Live "our estimate" while they type, so sellers can price it right.
  useEffect(() => {
    setEstimate(null);
    if (!car.manufacturer || !car.model || !car.year || car.odometer === undefined || car.odometer === "") return;
    const t = setTimeout(() => {
      api("/estimate", { method: "POST", body: cleanInputs({ ...car, years_ahead: 1 }) }).then(setEstimate).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [car]);

  const head = (
    <>
      <Kicker>Price it before you list it</Kicker>
      <Display>Selling tools</Display>
    </>
  );
  if (!meta) return <div className="page page-loading">{head}<p className="muted">{error || "Loading…"}</p></div>;

  async function pickPhoto(file) {
    setPhoto(file);
    setGuess("Looking at your photo…");
    try {
      const form = new FormData();
      form.append("photo", file);
      const r = await api("/identify", { method: "POST", form });
      const best = r.models[0];
      if (best) {
        setCar((c) => ({ ...c, manufacturer: best.manufacturer, model: best.model, family: best.family || "", trim: "", type: r.types[0]?.type || c.type, paint_color: r.colors[0]?.paint_color || c.paint_color }));
        setGuess(`Looks like a ${best.label}. Fix it below if that's wrong.`);
      } else setGuess("");
    } catch {
      setGuess(""); // photo recognition is optional
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const photo_url = photo ? await shrinkPhoto(photo) : null;
      setDone(await api("/listings", { method: "POST", body: cleanInputs({ ...car, price, description: desc, photo_url }) }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="page">
        {head}
        <div className="panel">
          <h3>Your car is listed.</h3>
          <div className="result-top">
            <div>
              <div className="label">Our estimate</div>
              <div className="num-hero">{money(done.estimate)}</div>
            </div>
            <div className="deal-box">
              <div className="label">Your price {money(done.price)}</div>
              <DealTag tier={done.deal_tier} gap={done.estimate - done.price} size="lg" />
            </div>
          </div>
          <p className="muted small">This site has no server, so your listing lives in this browser: it shows up in Listings and in Saved → My listings for you, but nobody else can see it.</p>
          <div className="row gap">
            <button className="btn btn-red" onClick={() => nav("/seller/me")}>
              View my shop
            </button>
            <button
              className="btn btn-line"
              onClick={() => {
                setDone(null);
                setPhoto(null);
                setGuess("");
                setPrice("");
                setDesc("");
              }}
            >
              Post another
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="page">
      {head}
      <p className="lede">Add a photo and we'll guess the car. Our model suggests a fair price as you fill it in and shows how buyers would see your price. Your practice listing stays in this browser; nobody else sees it.</p>
      <form className="panel" onSubmit={submit}>
        <label className={`drop big ${preview ? "has" : ""}`}>
          {preview ? (
            <img src={preview} alt="your car" />
          ) : (
            <span>
              <b>📷</b>
              Add a photo
            </span>
          )}
          <input type="file" accept="image/*" capture="environment" onChange={(e) => e.target.files[0] && pickPhoto(e.target.files[0])} hidden />
        </label>
        {guess && <p className="muted small">{guess}</p>}
        <CarForm meta={meta} value={car} onChange={setCar} />
        <div className="grid3">
          <label>
            <span>Your price</span>
            <input type="number" min="1" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder={estimate && !estimate.collector ? `Fair price ≈ ${money(estimate.estimate)}` : ""} />
          </label>
          <label className="span2">
            <span>Description</span>
            <textarea rows="2" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Trim, options, service history…" />
          </label>
        </div>
        {estimate?.collector && (
          <p className="price-hint">
            <b>Collector or exotic car.</b> Our model says {money(estimate.estimate)}, but for cars like this it has come out far below what dealers ask today, so don't set your price from it.
            {estimate.collector.snapshot && (
              <>
                {" "}
                For reference, {estimate.collector.snapshot.ads} dealer ads for this {estimate.collector.snapshot.trim ? "trim and " : ""}model year that we saw on {fmtDay(estimate.collector.as_of)} asked{" "}
                {money(estimate.collector.snapshot.low)} – {money(estimate.collector.snapshot.high)} (asking prices{estimate.collector.snapshot.trims > 1 ? ", mixed trims" : ""}; not a valuation).
              </>
            )}
          </p>
        )}
        {estimate && !estimate.collector && (
          <p className="price-hint">
            Our model says <b>{money(r50(estimate.estimate))}</b> (usually {money(r50(estimate.low))} – {money(r50(estimate.high))}) at a dealer
            {estimate.seller ? (
              <>
                ; sold privately, cars like it usually go for about <b>{money(r50(estimate.seller.private))}</b>, and a dealer would likely offer about{" "}
                {money(r50(estimate.seller.trade_in))} as a trade-in
              </>
            ) : (
              "; private sellers often ask a little less"
            )}
            .
            {price && (
              <>
                {" "}
                At {money(Number(price))} buyers will see <DealTag tier={dealTier(Number(price), estimate.estimate, estimate.spread, estimate.range_pct).tier} gap={estimate.estimate - Number(price)} />
              </>
            )}
          </p>
        )}
        <button className="btn btn-red btn-lg" disabled={busy}>
          {busy ? "Posting…" : "Post it →"}
        </button>
        {error && <div className="banner banner-error">{error}</div>}
      </form>
    </div>
  );
}
