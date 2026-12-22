import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CarForm, { cleanInputs, famKey } from "../components/CarForm";
import { ValueGauge } from "../components/Art";
// the chart library is big, so it loads with the first result instead of with the page
const ValueChart = lazy(() => import("../components/ValueChart"));
import { DealTag, Display, Kicker } from "../components/ui";
import { api, carName, getMeta, load, makeName, modelName, money, title, warmPriceModel } from "../lib/api";
import { getPrefs, saveValuation } from "../lib/store";
import { shrinkPhoto } from "../lib/shrink";
import { StaticFeed } from "../components/Feeds";
import PriceGuide from "../components/PriceGuide";
import RecentComps from "../components/RecentComps";
import OwnershipCost from "../components/OwnershipCost";
import { carFromParams, compareQuery, valueQuery } from "../lib/share";
import { useModelPhoto } from "../lib/photos";
import { fmtDay } from "../engine/collector.js";
import DealMath from "../components/DealMath";

let chartP;
const prefetchChart = () => (chartP ||= import("../components/ValueChart").catch(() => (chartP = null)));

// "Couldn't reach NHTSA" -> "couldn't reach NHTSA"; leaves acronyms like "NHTSA ..." alone
const lowerFirst = (t) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

export default function Value({ user }) {
  const [params] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [ident, setIdent] = useState(null);
  const [identifying, setIdentifying] = useState(false);
  const [progress, setProgress] = useState(null);
  const [car, setCar] = useState(() => carFromParams(params));
  const [asking, setAsking] = useState(params.get("asking") || "");
  const [shareMsg, setShareMsg] = useState("");
  const [comps, setComps] = useState(null);
  const [recalls, setRecalls] = useState(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [pasteMsg, setPasteMsg] = useState("");

  // "Paste a listing": fill the form from an ad's text
  async function fillFromListing(text = pasted, runIfComplete = false) {
    const r = await api("/parse-listing", { method: "POST", body: { text } });
    const { asking: ask, vin, vin_decoded: decoded, vin_error: vinError, odometer_km: km, ...fields } = r;
    const got = Object.keys(fields);
    if (!got.length && !ask) return setPasteMsg(vinError ? `Found VIN ${vin}, but ${lowerFirst(vinError)}.` : "Couldn't find a VIN, year, make, model, mileage or price in that text.");
    setCar((c) => ({ title_status: "clean", accident_history: "unknown", state: c.state, ...fields }));
    if (ask) setAsking(ask);
    setResult(null);
    const missing = ["year", "manufacturer", "model", "odometer"].filter((k) => !r[k]).map((k) => ({ manufacturer: "make", odometer: "mileage" })[k] || k);
    const from = decoded ? `VIN ${vin} is a ${decoded}. ` : vinError ? `Found VIN ${vin}, but ${lowerFirst(vinError)}, so this comes from the text. ` : "";
    const auto = runIfComplete && !missing.length;
    // what we read, so a wrong guess is easy to spot before trusting the estimate
    const read = [
      fields.year,
      fields.manufacturer && makeName(fields.manufacturer),
      fields.model && modelName(fields.model),
      fields.trim,
      fields.odometer && `${Number(fields.odometer).toLocaleString()} mi${km ? ` (from ${Number(km).toLocaleString()} km)` : ""}`,
      fields.state && String(fields.state).toUpperCase(),
      fields.title_status && fields.title_status !== "clean" && `${fields.title_status} title`,
      fields.condition && `${fields.condition} condition`,
      ask && `asking ${money(Number(ask))}`,
    ].filter(Boolean);
    setPasteMsg(from + (read.length ? `Read: ${read.join(" · ")}. ` : "") + (missing.length ? `Filled in what we found. Still needed: ${missing.join(", ")}.` : auto ? "Filled in from the listing and estimated below. Fix anything we read wrong and estimate again." : "Filled in from the listing. Check the details, then estimate."));
    if (auto) setRunWhenReady(true);
  }
  const [runWhenReady, setRunWhenReady] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fromLink, setFromLink] = useState(false);
  // the car and asking price the result on screen was run for: the form can change after a result,
  // and only a newer run should replace what's shown (runRef drops answers from older runs)
  const [shown, setShown] = useState(null);
  const runRef = useRef(0);
  const [error, setError] = useState("");
  const [needPrice, setNeedPrice] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  // how close we've been on fresh dealer ads for cars of each age (market.fresh_pooled.by_age)
  const [byAge, setByAge] = useState(null);
  useEffect(() => {
    load("market_live").then((m) => setByAge(m?.fresh_pooled?.by_age || null)).catch(() => {});
  }, []);

  useEffect(() => {
    // show the form first, then start loading the model (~5 MB) while the visitor fills it in
    getMeta()
      .then((m) => {
        setMeta(m);
        setTimeout(warmPriceModel, 300);
      })
      .catch((e) => setError(e.message));
    getPrefs(user).then((p) => p?.state && setCar((c) => ({ ...c, state: c.state || p.state }))).catch(() => {});
  }, [user]);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  async function identify(file) {
    setPhoto(file);
    setIdent(null);
    setError("");
    setIdentifying(true);
    setProgress(null);
    try {
      const form = new FormData();
      form.append("photo", file);
      const r = await api("/identify", { method: "POST", form, onProgress: setProgress });
      setIdent(r);
      const best = r.models[0];
      setCar((c) => ({
        ...c,
        manufacturer: best?.manufacturer || r.makes[0]?.manufacturer || c.manufacturer,
        model: best?.model || c.model,
        family: best?.family || "",
        trim: "",
        type: r.types[0]?.confidence > 0.5 ? r.types[0].type : c.type,
        paint_color: r.colors[0]?.confidence > 0.5 ? r.colors[0].paint_color : c.paint_color,
      }));
    } catch (e) {
      setError(`Photo recognition didn't work (${e.message}). You can still fill in the details by hand.`);
    } finally {
      setIdentifying(false);
    }
  }

  // a shared link (…/value?year=2016&make=…&go=1) runs its valuation as soon as the page is ready
  const [autoRan, setAutoRan] = useState(false);
  // a new link while this page is open (e.g. another shared link) starts over with its car
  const qs = params.toString();
  const [lastQs, setLastQs] = useState(qs);
  useEffect(() => {
    if (qs === lastQs) return;
    setLastQs(qs);
    runRef.current++;
    setBusy(false);
    setCar(carFromParams(params));
    setAsking(params.get("asking") || "");
    setResult(null);
    setAutoRan(false);
  }, [qs]); // eslint-disable-line react-hooks/exhaustive-deps
  // text pasted on the home page: fill the form, and estimate right away if it has everything
  useEffect(() => {
    if (!meta || params.get("from") !== "paste") return;
    let text = "";
    try {
      text = sessionStorage.getItem("autoestima-paste") || "";
      sessionStorage.removeItem("autoestima-paste");
    } catch {}
    if (!text) return;
    setPasting(true);
    setPasted(text);
    fillFromListing(text, true).catch((e) => setPasteMsg(e.message));
  }, [meta]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!runWhenReady || !meta || !(car.year && car.manufacturer && car.model && car.odometer)) return;
    setRunWhenReady(false);
    run(true);
  }, [runWhenReady, car, meta]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!meta || autoRan || params.get("go") !== "1") return;
    setAutoRan(true);
    if (car.year && car.manufacturer && car.model && car.odometer) run(true);
  }, [meta, autoRan, car]); // eslint-disable-line react-hooks/exhaustive-deps

  async function share() {
    const url = `${location.origin}${location.pathname}#/value?${valueQuery(rc, ra)}`;
    try {
      if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) await navigator.share({ title: `${carName(rc)} · Autoestima`, url });
      else {
        await navigator.clipboard.writeText(url);
        setShareMsg("Link copied. Anyone who opens it sees this valuation.");
      }
    } catch {
      setShareMsg(url);
    }
  }

  async function submit(e) {
    e.preventDefault();
    run();
  }

  // byLink: started by a shared link or a pasted listing rather than the form's button
  async function run(byLink = false) {
    const id = ++runRef.current;
    setFromLink(byLink);
    const snap = { car: { ...car }, asking };
    const current = () => id === runRef.current;
    setBusy(true);
    setError("");
    setSavedMsg("");
    setShareMsg("");
    setComps(null);
    setRecalls(null);
    try {
      const body = cleanInputs({ ...car, asking_price: asking });
      const r = await api("/estimate", { method: "POST", body });
      if (!current()) return;
      setShown(snap);
      setResult(r);
      api("/comps", { params: { make: car.manufacturer, model: car.model, trim: car.trim, year: car.year, odometer: car.odometer, title_status: car.title_status, condition: car.condition, state: car.state } })
        .then((c) => current() && setComps(c))
        .catch(() => current() && setComps([]));
      import("../lib/recalls")
        .then(({ fetchRecalls }) => fetchRecalls(car.manufacturer, car.model, car.year))
        .then((x) => current() && setRecalls(x))
        .catch(() => current() && setRecalls(null));
      setTimeout(() => document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (e) {
      if (!current()) return;
      setResult(null); // don't leave the previous car's value on screen
      setError(e.message);
      if (/MSRP/.test(e.message)) setNeedPrice(true);
    } finally {
      if (current()) setBusy(false);
    }
  }

  async function save() {
    const car = rc;
    try {
      const photo_url = photo ? await shrinkPhoto(photo, 320, 0.7) : null;
      await saveValuation(user, {
        // keep the body type the model used, so the saved card draws the right silhouette
        inputs: { ...cleanInputs(car), ...(!car.type && result.row?.type && result.row.type !== "unknown" ? { type: result.row.type } : {}) },
        identified: ident ? { models: ident.models, makes: ident.makes, types: ident.types } : null,
        estimate: result.estimate,
        low: result.low,
        high: result.high,
        curve: result.collector ? null : result.curve, // no depreciation curve for collector and exotic cars
        collector: !!result.collector,
        photo_url,
        model_version: result.model_version,
      });
      setSavedMsg("Saved on this browser. Find it under Saved → Valuations.");
    } catch (e) {
      setSavedMsg(`Couldn't save: ${e.message}`);
    }
  }

  if (!meta)
    return (
      <div className="page page-loading">
        <Kicker>Valuation</Kicker>
        <Display>Value your car</Display>
        {error ? <div className="banner banner-error">{error}</div> : <p className="muted">Loading…</p>}
      </div>
    );

  const now = result?.curve.find((p) => p.kind === "now");
  const end = result?.curve[result.curve.length - 1];
  const factors = result?.factors.slice(1) || [];
  const maxEff = Math.max(10, ...factors.map((f) => Math.abs(f.pct_effect)));

  const rc = shown?.car || car;
  const ra = shown ? shown.asking : asking;
  // the form tidies a shared link's fields once it loads ("civic" -> "Civic", a blank title -> clean), which
  // isn't an edit
  const key = (c, a) => JSON.stringify(cleanInputs({ ...c, title_status: c.title_status || "clean", asking_price: a })).toLowerCase();
  const edited = !!(result && shown && key(car, asking) !== key(shown.car, shown.asking));
  const shownName = carName(rc) + (rc.trim && !String(rc.model || "").toLowerCase().includes(String(rc.trim).toLowerCase()) ? ` ${rc.trim}` : "");
  return (
    <div className="page">
      <Kicker>Valuation</Kicker>
      <Display>Value your car</Display>
      <p className="lede">Snap or upload a photo and we'll guess the car. Confirm the details and get its value today and over the next five years.</p>
      {/* a shared or example link estimates as the page opens: say so up here, since the form's button is below the fold on a phone */}
      {busy && fromLink && !result && car.year && car.manufacturer && car.model && (
        <div className="banner" aria-hidden="true">
          <b>Working out the value of the {carName(car)}…</b> The first estimate on a device downloads the price model (about 4 MB) once, so it can take a few seconds on a slow connection.
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <span className="step-n">01</span>
          <h2>Photo</h2>
          <span className="muted small">optional</span>
        </div>
        <div className="photo-row">
          <label className={`drop ${preview ? "has" : ""}`}>
            {preview ? (
              <img src={preview} alt="your car" />
            ) : (
              <span>
                <b>📷</b>
                Take or upload a photo
              </span>
            )}
            <input type="file" accept="image/*" capture="environment" onChange={(e) => e.target.files[0] && identify(e.target.files[0])} hidden />
          </label>
          <div className="ident">
            {!identifying && !ident && (
              <p className="muted">
                A SigLIP vision model runs right in your browser and matches the photo against about 350 car models from our data. Nothing is uploaded. The first photo downloads the model once (55 to 63 MB, depending on the browser), so it can take a minute.
              </p>
            )}
            {identifying && (
              <p>
                <span className="spinner" />{" "}
                {progress?.stage || "Starting the photo model…"}
                {progress?.total ? ` · ${progress.total > 1e5 ? `${Math.round(progress.loaded / 1e6)} of ${Math.round(progress.total / 1e6)} MB` : `${progress.loaded} of ${progress.total}`}` : ""}
                {progress?.total && <span className="bar-track"><span style={{ width: `${Math.round((progress.loaded / progress.total) * 100)}%` }} /></span>}
                <span className="muted small block">You can fill in the form below meanwhile.</span>
              </p>
            )}
            {ident && (
              <>
                                <Kicker>Best guesses · tap one</Kicker>
                <div className="chips">
                  {(ident.models.length ? ident.models : ident.makes).map((m) => (
                    <button
                      key={m.label}
                      type="button"
                      className={`chip ${car.manufacturer === m.manufacturer && (!m.family || famKey(car.model) === famKey(m.family) || car.model === m.model) ? "on" : ""}`}
                      onClick={() => setCar({ ...car, manufacturer: m.manufacturer, model: m.model || "", family: m.family || "", trim: "" })}
                    >
                      {m.label || makeName(m.manufacturer)}
                      <small>{Math.round(m.confidence * 100)}%</small>
                    </button>
                  ))}
                </div>
                <p className="muted small">
                  Looks like a {ident.types[0]?.type} in {ident.colors[0]?.paint_color}. {ident.note}
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* the chart library (~100 KB gzipped) starts loading once the visitor starts on the form, not with the page */}
      <form className="panel" onSubmit={submit} onFocusCapture={prefetchChart} onPointerDownCapture={prefetchChart}>
        <div className="panel-head">
          <span className="step-n">02</span>
          <h2>Details</h2>
        </div>
        <div className="paste-box">
          {!pasting ? (
            <button type="button" className="link" onClick={() => setPasting(true)}>
              Have a listing or a VIN? Paste it and we'll fill this in →
            </button>
          ) : (
            <>
              <label className="span3">
                <span>Listing text or VIN</span>
                <textarea rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="e.g. 2016 Honda Civic EX, 85k miles, clean title, $11,500 obo (a VIN works too; it’s looked up with NHTSA’s public decoder)" />
              </label>
              <div className="row gap wrap">
                <button type="button" className="btn btn-line btn-sm" onClick={() => fillFromListing()} disabled={!pasted.trim()}>
                  Fill in from listing
                </button>
                <button type="button" className="link small" onClick={() => setPasting(false)}>
                  Cancel
                </button>
              </div>
              {pasteMsg && <p className="hint">{pasteMsg}</p>}
            </>
          )}
        </div>
        <CarForm openMore={needPrice}
          meta={meta}
          value={car}
          onChange={setCar}
          extra={
            <label className="asking">
              <span>Asking price · optional</span>
              <input type="number" min="0" value={asking} onChange={(e) => setAsking(e.target.value)} placeholder="Looking at a listing? Enter its price and we'll rate the deal" />
            </label>
          }
        />
        <button className="btn btn-red btn-lg" disabled={busy}>
          {busy ? "Estimating…" : "Estimate value →"}
        </button>
        {error && (
          <div className="banner banner-error" role="alert">
            {error}
          </div>
        )}
      </form>
      {/* read out by screen readers when an estimate lands, since the result appears below the form */}
      <p className="sr-only" aria-live="polite">
        {busy
          ? "Estimating."
          : result && shown
            ? result.collector
              ? `Result for the ${shownName}: this car is flagged, so our figure isn't reliable. See the note at the top of the result.`
              : `Result for the ${shownName}: estimated dealer asking price ${money(r50(result.estimate))}, usually ${money(r50(result.low))} to ${money(r50(result.high))}.`
            : ""}
      </p>

      {result && (
        <section className="panel result" id="result">
          <p className="print-only muted small">
            Autoestima valuation · {new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · nathan-tran2.github.io/autoestima · a
            model's estimate of dealer asking prices, not an appraisal
          </p>
          <div className="panel-head">
            <span className="step-n">03</span>
            <h2>
              {shownName}
            </h2>
            {!preview && <ResultPhoto car={{ ...rc, year: Number(result.year ?? rc.year) }} />}
          </div>
          {edited && (
            <div className="banner banner-warn no-print" role="status">
              You've changed the details above since this estimate. It's still for the car named here; press Estimate value to update it.
            </div>
          )}
          {result.year_warning && <div className="banner banner-warn">{result.year_warning}</div>}
          {result.collector && <CollectorNote c={result.collector} />}
          {result.collector?.snapshot && <AskSnapshot c={result.collector} name={carName({ ...rc, year: Number(result.year ?? rc.year) })} />}
          {!result.collector && <InShort result={result} asking={Number(ra) || 0} />}
          {result.mode === "retention" && !result.collector && (
            <div className="banner banner-warn">
              Rare or exotic car: we have few or no listings of it, so this estimate comes from its price when new and how much similar cars kept. The range is wider for that reason.
            </div>
          )}
          <div className="result-top">
            <div className="gauge-wrap">
              <div className="label">{result.collector ? "Our 2021-based figure, likely far too low" : "Estimated value"}</div>
              <ValueGauge estimate={result.estimate} low={result.low} high={result.high} asking={Number(ra) || 0} unsure={!!result.collector} />
              {result.support && (
                <div className={`support support-${result.support.level}`}>
                  {
                    {
                      high: `Strong data support · ${result.support.listings.toLocaleString()} training listings of this model`,
                      medium: result.support.shared_name
                        ? `Some data support · ${result.support.listings.toLocaleString()} training listings under this name, which also covers a different car`
                        : `Some data support · ${result.support.listings.toLocaleString()} training listings of this model`,
                      low: result.support.shared_name
                        ? `Thin data · only ${result.support.listings} training listings under this name, which also covers a different car`
                        : `Thin data · only ${result.support.listings} training listings of this model`,
                      rough: result.support.why === "unknown_model" ? "Rough · a model our 2021 listings don't have, priced from its make's other listings" : "Rough · priced from its new price, not listings",
                      collector: "Not reliable for this car · see the note above",
                    }[result.support.level]
                  }
                </div>
              )}
              {result.market?.model?.ads > 0 && !result.collector && (
                // market.model_factors (model/model_calibrate.mjs): this model was priced against recent dealer ads
                <div className="support support-checked">
                  Checked against {result.market.model.ads} recent dealer ads{result.market.model.newer_from ? `, ${result.market.model.newer_from} and newer` : ""} ·{" "}
                  {Math.round((result.market.model.factor - 1) * 100) === 0 ? "about right" : `${result.market.model.factor < 1 ? "−" : "+"}${Math.abs(Math.round((result.market.model.factor - 1) * 100))}%`}
                </div>
              )}
              {byAge && !result.collector && (() => {
                // the fresh dealer-ad tests by model year (model/fresh_pooled.mjs): older cars miss by about twice as much
                const y = Number(rc.year);
                const g = byAge.find((a) => y >= a.from && y <= a.to) || (y > byAge[byAge.length - 1]?.to ? byAge[byAge.length - 1] : null);
                return (
                  <div className="support support-age">
                    {g
                      ? `Fresh dealer-ad tests, ${g.from}–${g.to} cars: typical miss ${Math.round(g.median_miss)}% (${g.ads.toLocaleString()} ads)`
                      : `Cars this old haven't been tested against today's dealer ads yet`}
                  </div>
                );
              })()}
            </div>
            <div className="result-side">
            {result.deal && (
              <div className="deal-box">
                <div className="label">Asking {money(Number(ra))}</div>
                {Number(ra) < 0.45 * result.estimate ? (
                  <div className="deal-tag-lg deal-suspect">Unusually low</div>
                ) : (
                  <DealTag tier={result.deal.tier} gap={Math.round(result.estimate / 50) * 50 - Number(ra)} size="lg" />
                )}
                <div className="muted small">
                  {result.deal.percentile == null
                    ? `${Math.round(Math.abs(1 - result.deal.ratio) * 100)}% ${result.deal.ratio < 1 ? "below" : "above"} our estimate`
                    : result.deal.percentile >= 95
                      ? "Higher than over 95% of 2021 asking prices for similar cars, adjusted to today"
                      : result.deal.percentile <= 5
                        ? "Lower than over 95% of 2021 asking prices for similar cars, adjusted to today"
                        : result.deal.percentile >= 50
                          ? `Higher than about ${result.deal.percentile}% of 2021 asking prices for similar cars, adjusted to today`
                          : `Lower than about ${100 - result.deal.percentile}% of 2021 asking prices for similar cars, adjusted to today`}
                </div>
                {Number(ra) < 0.45 * result.estimate && (
                  <div className="deal-warning small">
                    It's under half our estimate. Ads this far under are often a monthly payment or a down payment, or the car has a salvage or rebuilt title. Check the full cash price, the title and the car's condition.
                  </div>
                )}
              </div>
            )}
            {result.new_price &&
              (result.new_price.source !== "you" && result.new_price.year && Math.abs(result.new_price.year - Number(result.year ?? rc.year)) > 3 ? (
                // more than 3 model years off (the price list stops at 2010 for Ram trucks, 2017 for most): don't show it as this car's price
                <div>
                  <div className="label">Price when new</div>
                  <div className="num-lg">—</div>
                  <div className="muted small">Our price list stops at {result.new_price.year} for this model. Add the sticker price under “More details” to use it.</div>
                </div>
              ) : (
                <div>
                  <div className="label">Price when new</div>
                  <div className="num-lg">{money(result.new_price.price)}</div>
                  <div className="muted small">
                    {result.collector
                      ? result.new_price.source === "you"
                        ? "your number"
                        : `${result.new_price.year} base price, before trims and options`
                      : result.new_price.source !== "you" && result.new_price.year && result.new_price.year !== Number(result.year ?? rc.year)
                      ? `${result.new_price.year} model's base price; our price list stops there, so yours likely cost more`
                      : `worth ~${Math.round(result.new_price.kept)}% of that now${result.new_price.source === "you" ? " · your number" : ` · ${result.new_price.year} base`}`}
                  </div>
                </div>
              ))}
            {now && end && end !== now && !result.collector && (
              <div>
                <div className="label">In {end.calendar_year - now.calendar_year} years, projected</div>
                <div className="num-lg">{money(end.value)}</div>
                <div className="muted small">
                  {now.value >= end.value ? "−" : "+"}
                  {Math.round((Math.abs(now.value - end.value) / now.value) * 100)}% at ~{Math.round((end.odometer - now.odometer) / (end.calendar_year - now.calendar_year) / 1000)}k mi/yr
                </div>
              </div>
            )}
            </div>
          </div>

          {!result.collector && (
            <>
              <Kicker>Asking-price guide</Kicker>
              <PriceGuide estimate={result.estimate} asking={Number(ra) || 0} spread={result.spread} outer={result.range_pct} />
            </>
          )}
          <div id="today-ads" />
          <Kicker>Check today's ads</Kicker>
          <div className="rc-wrap">
            <RecentComps car={{ ...rc, year: Number(result.year ?? rc.year) }} estimate={result.estimate} collector={!!result.collector} band={result.market?.paste ?? result.market?.pasted_band} rangeHalf={result.low > 0 && result.high > result.low ? Math.log(result.high / result.low) / 2 : null} />
          </div>

          {!result.collector && (
            <>
              <Kicker>Value over time</Kicker>
              <Suspense fallback={<div className="chart-loading" />}>
                <ValueChart curve={result.curve} currentYear={meta.current_year} />
              </Suspense>
            </>
          )}

          <Kicker>Cost to own</Kicker>
          <OwnershipCost car={rc} result={result} asking={Number(ra) || null} />

          <div className="no-print">
            <Kicker>Buying or selling: the money</Kicker>
            <DealMath buyPrice={Number(ra) || (result.collector ? null : result.estimate)} sellPrice={result.seller?.private} />
          </div>

          {/* no priced scenarios for flagged cars: they'd be offsets from a figure we already call unreliable */}
          {result.what_if?.length > 0 && !result.collector && (
            <>
              <Kicker>What if</Kicker>
              <p className="muted small">The same car with one detail changed, priced again by the model. These are model scenarios for comparing, not promises of what a repair or a title change would earn.</p>
              <ul className="whatif">
                {result.what_if
                  .filter((w) => w.value != null)
                  .map((w) => (
                    <li key={w.label}>
                      <span>{w.label}</span>
                      <b>{money(Math.round(w.value / 50) * 50)}</b>
                      <span className={w.change >= 0 ? "up" : "down"}>
                        {w.change >= 0 ? "+" : "−"}
                        {money(Math.abs(Math.round(w.change / 50) * 50))}
                      </span>
                    </li>
                  ))}
              </ul>
            </>
          )}

          <Kicker>What moved the price</Kicker>
          <p className="muted small">
            Each bar is a SHAP value: how much that detail moved this car's estimate compared with an average car in our data ({money(result.factors[0].baseline)}). It shows how the model
            weighed each detail, not what changing it would do{result.collector ? "." : "; for that, see What if above."}
            {result.collector && " For this car they explain our 2021-based figure, which the note at the top says not to rely on."}
          </p>
          <ul className="factors">
            {factors.map((f) => (
              <li key={f.feature}>
                <span className="f-name">
                  {f.label} <b>{/\d/.test(f.value) ? f.value : title(f.value)}</b>
                </span>
                <span className="f-bar">
                  <span className="axis" />
                  <span className={`bar ${f.pct_effect >= 0 ? "up" : "down"}`} style={{ width: `${(Math.abs(f.pct_effect) / maxEff) * 50}%` }} />
                </span>
                <span className={`f-val ${f.pct_effect >= 0 ? "up" : "down"}`}>
                  {f.pct_effect >= 0 ? "+" : ""}
                  {f.pct_effect}%
                </span>
              </li>
            ))}
          </ul>

          {recalls && recalls.count > 0 && (
            <>
              <Kicker>Safety recalls</Kicker>
              <p className="muted small">
                NHTSA lists {recalls.count} recall{recalls.count === 1 ? "" : "s"} for the {rc.year} {makeName(rc.manufacturer)} {rc.model}. They cover the model year, so this car may already be
                fixed: check its VIN at{" "}
                <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">
                  nhtsa.gov/recalls
                </a>
                , or ask the seller for the repair records. Only the year, make and model were sent to NHTSA.
              </p>
              <ul className="recalls">
                {recalls.items.slice(0, 4).map((r) => (
                  <li key={r.id}>
                    <b>{title(r.component)}</b>
                    {r.serious && <span className="recall-flag">Park it until repaired</span>}
                    <span className="muted small">
                      {" "}
                      · {r.date} · campaign {r.id}
                    </span>
                    <div className="small">{r.summary}</div>
                  </li>
                ))}
              </ul>
              {recalls.count > 4 && <p className="muted small">And {recalls.count - 4} more on nhtsa.gov.</p>}
            </>
          )}

          {comps && comps.length > 0 && (
            <div className="no-print">
              <Kicker>Similar 2021 listings</Kicker>
              <p className="muted small">
                The closest {comps.length === 1 ? "ad" : `${comps.length} ads`} in our 2021 data by model, year, mileage, title and trim, at their 2021 asking prices (today's market is
                about {Math.round(Math.abs(1 - (result.market?.factor ?? 1)) * 100)}% {(result.market?.factor ?? 1) < 1 ? "lower" : "higher"}). Only close matches are shown; open one to see how the model rated it.
              </p>
              <div className="comps">
                <StaticFeed user={user} items={comps} empty={null} min={170} reasons />
              </div>
            </div>
          )}

          {result.notes.filter((n) => n !== result.year_warning).map((n) => (
            <p key={n} className="muted small">
              {n}
              {result.market?.group && n.startsWith("Prices come from") && (
                <>
                  {" "}
                  <Link to="/about">How we checked this against today's ads</Link>.
                </>
              )}
            </p>
          ))}
          <div className="row gap wrap no-print">
            <button className="btn btn-red" onClick={save}>
              Save valuation
            </button>
            <button className="btn btn-line" onClick={() => window.print()}>
              Print or save as PDF
            </button>
            <button className="btn btn-line" onClick={share}>
              Share link
            </button>
            <Link to={`/compare?${compareQuery([rc]).replace("&go=1", "")}`} className="btn btn-line">
              Compare with another car
            </Link>
            <Link to={`/shop?make=${rc.manufacturer}&q=${encodeURIComponent((rc.model || "").split(" ")[0])}`} className="btn btn-line">
              Shop {makeName(rc.manufacturer)} {modelName((rc.model || "").split(" ")[0])}s →
            </Link>
          </div>
          {savedMsg && <p className="small">{savedMsg}</p>}
          {shareMsg && <p className="small share-msg">{shareMsg}</p>}
        </section>
      )}
    </div>
  );
}

// A Commons photo of the same model (nearest model year we have) beside the result, so the visitor can see
// we read the right car. Skipped when they added their own photo, which is already on the page.
// Collector and exotic cars: the 2021 data can't price them today (src/engine/collector.js), so say so plainly,
// with how the model did on current ads for such cars and, when we saw some, what this model year asked.
function CollectorNote({ c }) {
  const t = c.test;
  return (
    <div className="banner banner-warn collector-note">
      <b>Limited pricing reliability.</b>{" "}
      {c.kind === "trim" ? `${c.label}s and other track or collector trims` : c.label === "exotic" ? "Exotic cars like this" : "Cars like this"} sell for far more today than our 2021 data
      suggests: it has few of them, only base-trim new prices, and none of the collector demand since.
      {t && ` On ${t.ads} current ${c.test_source} dealer ads for cars we flag this way, our figure came out a median ${Math.abs(Math.round(t.bias_pct))}% below asking.`} Go by
      today's ads below rather than this number: paste a few of them there for a figure based on them. We don't label deals for these cars.
    </div>
  );
}

// The answer in three lines, before the gauge and charts: what it's worth, what an asking price means,
// and what selling it brings. Everything here is already on the page further down, just said plainly.
const r50 = (x) => Math.round(x / 50) * 50;
const DEAL_PHRASE = { "Great deal": "a great deal", "Good deal": "a good deal", "Typical price": "a typical price", "High price": "a high price", Overpriced: "overpriced" };
function InShort({ result, asking }) {
  const d = result.deal;
  const gap = asking ? Math.abs(r50(result.estimate - asking)) : 0;
  const warn = asking && asking < 0.45 * result.estimate;
  const rough = result.support?.level === "rough" || result.mode === "retention";
  return (
    <div className="in-short" aria-label="In short">
      <div className="label">In short</div>
      <ul>
        <li>
          Estimated dealer asking price: <b>{money(r50(result.estimate))}</b>. Similar cars usually ask {money(r50(result.low))} to {money(r50(result.high))}.
        </li>
        {asking > 0 && d && (
          <li>
            {warn ? (
              <>
                At {money(asking)} it's <b>unusually low</b>, under half our estimate. Check that it's the full cash price, and check the title and the car's condition.
              </>
            ) : (
              <>
                At {money(asking)} it's <b>{DEAL_PHRASE[d.label] || d.label.toLowerCase()}</b>
                {gap >= 100 ? `, ${money(gap)} ${asking < result.estimate ? "under" : "over"} our estimate` : ", right at our estimate"}.
              </>
            )}
          </li>
        )}
        {result.seller && (
          <li>
            Selling it: roughly <b>{money(r50(result.seller.private))}</b> privately, roughly {money(r50(result.seller.trade_in))} as a trade-in (from how Edmunds' private-sale and
            trade-in values compare with dealer prices for {result.seller.rows} cars, not a separate model).
          </li>
        )}
        <li className="muted">
          {rough && "This one is rough (few listings of it), so "}
          <a href="#today-ads" onClick={(e) => { e.preventDefault(); document.getElementById("today-ads")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
            {rough ? "check" : "Check"} today's ads
          </a>{" "}
          before you decide{asking > 0 ? ", and get a history report and an inspection" : ""}.
        </li>
      </ul>
    </div>
  );
}

// What dealer ads for this model year (or trim) asked when we looked: kept apart from the valuation and
// labeled so the low-high isn't read as a likely range for this car.
const SOURCES = { "cars.com": "Cars.com", autotrader: "Autotrader" };
function AskSnapshot({ c, name }) {
  const s = c.snapshot;
  const src = s.source.split(" + ").map((x) => SOURCES[x] || x).join(" and ");
  return (
    <div className="snap-box">
      <div className="label">Observed dealer listings, not a valuation</div>
      <div>
        {name}
        {s.trim ? ` ${s.trim}` : ""}: {s.ads} {src} ads, collected {fmtDay(c.as_of)}
      </div>
      <div className="num-md">
        Asking {money(s.low)} – {money(s.high)}
      </div>
      <div className="muted small">
        {s.trims > 1 ? "Mixed trims, mileages and conditions." : "Same trim; mileages and conditions vary."} Asking prices, not sale prices, and not a likely range
        for your car.
      </div>
    </div>
  );
}

function ResultPhoto({ car }) {
  const p = useModelPhoto(car);
  const [failed, setFailed] = useState("");
  if (!p?.url || failed === p.url) return null;
  const when = p.gap === 0 ? "Same model year" : p.year ? `${p.year} model` : "Same model";
  return (
    <figure className="result-photo">
      <img src={p.url} alt={`A ${makeName(car.manufacturer)} ${modelName(car.model)}`} loading="lazy" onError={() => setFailed(p.url)} />
      <figcaption>{when}, not your car · Wikimedia Commons</figcaption>
    </figure>
  );
}

