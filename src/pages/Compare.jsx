import { Suspense, lazy, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CarForm, { cleanInputs } from "../components/CarForm";
import { Display, Kicker } from "../components/ui";
import { api, carName, getMeta, money, warmPriceModel } from "../lib/api";
import { COMPARE_KEYS, compareQuery } from "../lib/share";
import { useModelPhoto } from "../lib/photos";

const CompareChart = lazy(() => import("../components/CompareChart"));
const COLORS = ["var(--accent)", "var(--up)", "#c2410c"];
const blank = () => ({ title_status: "clean", accident_history: "none", condition: "good" });

// One car per "c" parameter: year|make|model|trim|mileage|condition, so a comparison can be shared.
const fromParam = (s) => {
  const c = blank();
  String(s)
    .split("|")
    .forEach((v, i) => v && (c[COMPARE_KEYS[i]] = v));
  return c;
};
const ready = (c) => c.year && c.manufacturer && c.model && c.odometer;

// one-click starting points, so the page shows something before anyone fills in a form
const car = (year, manufacturer, model, odometer) => ({ ...blank(), year, manufacturer, model, odometer });
const EXAMPLES = [
  ["Camry vs Accord", [car(2019, "toyota", "camry", 60000), car(2019, "honda", "accord", 60000)]],
  ["CR-V vs RAV4 vs CX-5", [car(2018, "honda", "cr-v", 70000), car(2018, "toyota", "rav4", 70000), car(2018, "mazda", "cx-5", 70000)]],
  ["F-150 vs Silverado vs Ram", [car(2017, "ford", "f-150", 90000), car(2017, "chevrolet", "silverado 1500", 90000), car(2017, "ram", "1500", 90000)]],
  ["Model 3 vs Camry Hybrid", [car(2020, "tesla", "model 3", 40000), car(2020, "toyota", "camry hybrid", 40000)]],
];

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [cars, setCars] = useState(() => {
    const list = params.getAll("c").slice(0, 3).map(fromParam);
    while (list.length < 2) list.push(blank());
    return list;
  });
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  // cost to own at the same miles for every car, so they're compared fairly (AAA regular, mid-Dec 2026)
  const [miles, setMiles] = useState(12000);
  const [gas, setGas] = useState(3.42);
  const [kwh, setKwh] = useState(0.42); // AAA public-charging average, Dec 2026; home is usually cheaper
  const [costs, setCosts] = useState([]);

  useEffect(() => {
    const ok = (results || []).filter((r) => r.result);
    if (!ok.length) return setCosts([]);
    const t = setTimeout(async () => {
      const out = await Promise.all(
        ok.map(async (r) => {
          try {
            const [fv, mpg] = await Promise.all([
              api("/future-value", { method: "POST", body: { inputs: cleanInputs(r.car), years: 5, mpy: miles === "" || miles == null ? 12000 : Number(miles) } }),
              api("/mpg", { params: { make: r.car.manufacturer, model: r.car.model, year: r.car.year } }).catch(() => null),
            ]);
            const mi = Number(miles) || 0;
            const fuel = !mpg ? null : mpg.electric ? (mi * 33.7 * kwh) / mpg.combined : (mi * gas) / mpg.combined;
            // no value-loss figure for collector and exotic cars: they don't follow the 2021 depreciation curve
            return { loss: fv && !r.result.collector ? (fv.now - fv.end) / 5 : null, fuel, mpg };
          } catch {
            return null;
          }
        }),
      );
      setCosts(out);
    }, 250);
    return () => clearTimeout(t);
  }, [results, miles, gas, kwh]);

  useEffect(() => {
    getMeta()
      .then((m) => {
        setMeta(m);
        setTimeout(warmPriceModel, 300);
      })
      .catch((e) => setError(e.message));
  }, []);

  // a shared comparison runs as soon as the page is ready
  useEffect(() => {
    if (meta && params.get("go") === "1" && cars.every(ready)) run();
  }, [meta]); // eslint-disable-line react-hooks/exhaustive-deps

  const setCar = (i) => (v) => setCars(cars.map((c, j) => (j === i ? v : c)));
  const [runNext, setRunNext] = useState(false);
  useEffect(() => {
    if (runNext) {
      setRunNext(false);
      run();
    }
  }, [runNext]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(e) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    setCopied("");
    const out = [];
    for (const c of cars) {
      try {
        out.push({ car: c, name: carName(c), result: await api("/estimate", { method: "POST", body: cleanInputs(c) }) });
      } catch (err) {
        out.push({ car: c, name: carName(c), error: err.message });
      }
    }
    setResults(out);
    setParams(new URLSearchParams(compareQuery(cars)), { replace: true });
    setBusy(false);
    setTimeout(() => document.getElementById("cmp-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied("Link copied.");
    } catch {
      setCopied(location.href);
    }
  }

  if (!meta)
    return (
      <div className="page page-loading">
        <Kicker>Compare</Kicker>
        <Display>Compare cars</Display>
        {error ? <div className="banner banner-error">{error}</div> : <p className="muted">Loading…</p>}
      </div>
    );

  const ok = (results || []).filter((r) => r.result);
  const rows = ok.map((r) => {
    const now = r.result.curve.find((p) => p.kind === "now") || r.result.curve[r.result.curve.length - 1];
    const end = r.result.curve[r.result.curve.length - 1];
    const years = Math.max(1, end.calendar_year - now.calendar_year);
    return { ...r, now, end, perYear: (now.value - end.value) / years, years, color: COLORS[results.indexOf(r)] };
  });
  const projected = rows.filter((r) => !r.result.collector);
  const cheapest = projected.length > 1 ? Math.min(...projected.map((r) => r.perYear)) : null;

  return (
    <div className="page">
      <Kicker>Compare</Kicker>
      <Display>Compare cars</Display>
      <p className="lede">Put two or three cars side by side: what each is worth now, what it cost new, how much value it's likely to lose over the next five years, and what that plus fuel costs a year at the same miles.</p>

      <div className="cmp-examples row gap wrap">
        <span className="muted small">Try:</span>
        {EXAMPLES.map(([label, list]) => (
          <button
            key={label}
            type="button"
            className="chip"
            onClick={() => {
              setCars(list.map((c) => ({ ...c })));
              setRunNext(true);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={run}>
        <div className="cmp-grid">
          {cars.map((c, i) => (
            <section key={i} className="panel cmp-car">
              <div className="panel-head">
                <span className="cmp-swatch" style={{ background: COLORS[i] }} />
                <h2>Car {i + 1}</h2>
                {cars.length > 2 && (
                  <button type="button" className="link small" onClick={() => setCars(cars.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                )}
              </div>
              <CarForm meta={meta} value={c} onChange={setCar(i)} compact />
            </section>
          ))}
        </div>
        <div className="row gap wrap">
          {cars.length < 3 && (
            <button type="button" className="btn btn-line" onClick={() => setCars([...cars, blank()])}>
              + Add a third car
            </button>
          )}
          <button className="btn btn-red btn-lg" disabled={busy || !cars.every(ready)}>
            {busy ? "Comparing…" : "Compare →"}
          </button>
        </div>
        {error && <div className="banner banner-error">{error}</div>}
      </form>

      {results && (
        <section className="panel" id="cmp-result">
          <div className="panel-head">
            <h2>Side by side</h2>
          </div>
          {results
            .filter((r) => r.error)
            .map((r) => (
              <div key={r.name} className="banner banner-warn">
                {r.name}: {r.error}{" "}
                <Link to={`/value?year=${r.car.year}&make=${r.car.manufacturer}&model=${encodeURIComponent(r.car.model)}&odometer=${r.car.odometer}`}>Open in Value my car</Link>
              </div>
            ))}
          {rows.length > 0 && (
            <>
              <div className="own-inputs cmp-cost-inputs">
                <label>
                  <span>Miles a year (same for every car)</span>
                  <input type="number" min="0" max="60000" step="500" value={miles} onChange={(e) => setMiles(e.target.value)} />
                </label>
                <label>
                  <span>Gas ($/gal)</span>
                  <input type="number" min="0" step="0.05" value={gas} onChange={(e) => setGas(Number(e.target.value) || 0)} />
                </label>
                {costs.some((c) => c?.mpg?.electric) && (
                  <label>
                    <span>Electricity ($/kWh)</span>
                    <input type="number" min="0" step="0.01" value={kwh} onChange={(e) => setKwh(Number(e.target.value) || 0)} />
                  </label>
                )}
              </div>
              <div className="table-wrap">
                <table className="table cmp-table">
                  <thead>
                    <tr>
                      <th />
                      {rows.map((r, i) => (
                        <th key={i}>
                          <CmpPhoto car={r.car} />
                          <span className="cmp-swatch" style={{ background: r.color }} />
                          {r.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Worth now</td>
                      {rows.map((r, i) => (
                        <td key={i} className="num">
                          <b>{money(r.result.estimate)}</b>
                          {r.result.collector && <span className="muted small"> · 2021-based, likely far too low</span>}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Likely range</td>
                      {rows.map((r, i) => (
                        <td key={i}>
                          {r.result.collector ? <span className="muted small">not reliable for this car</span> : <>{money(r.result.low)}–{money(r.result.high)}</>}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Price when new</td>
                      {rows.map((r, i) => (
                        <td key={i}>
                          {r.result.new_price && r.result.new_price.source !== "you" && r.result.new_price.year && Math.abs(r.result.new_price.year - Number(r.car.year)) > 3 ? (
                            <span className="muted small">— · our list stops at {r.result.new_price.year}</span>
                          ) : r.result.new_price ? (
                            <>
                              {money(r.result.new_price.price)}
                              {r.result.collector ? (
                                <span className="muted small"> · base price</span>
                              ) : r.result.new_price.source !== "you" && r.result.new_price.year && r.result.new_price.year !== Number(r.car.year) ? (
                                // the MSRP table stops at 2017 (2010 for Ram trucks): an older base price, so "keeps X%" would overstate
                                <span className="muted small"> · {r.result.new_price.year} base price</span>
                              ) : (
                                <span className="muted small"> · keeps {Math.round(r.result.new_price.kept)}%</span>
                              )}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>In {rows[0].years} years, projected</td>
                      {rows.map((r, i) => (
                        <td key={i}>
                          {r.result.collector ? (
                            <span className="muted small">— · not projected for collector cars</span>
                          ) : (
                            <>
                              {money(r.end.value)} <span className="muted small">at {Math.round(r.end.odometer / 1000)}k mi</span>
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Loses per year at its past pace of miles</td>
                      {rows.map((r, i) => (
                        <td key={i} className={cheapest != null && r.perYear === cheapest && !r.result.collector ? "cmp-best" : ""}>
                          {r.result.collector ? "—" : money(r.perYear)}
                          {cheapest != null && r.perYear === cheapest && !r.result.collector && <span className="small"> · least</span>}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Fuel a year</td>
                      {rows.map((r, i) => (
                        <td key={i}>
                          {costs[i]?.fuel != null ? money(costs[i].fuel) : "—"}{" "}
                          {costs[i]?.mpg && (
                            <span className="muted small">
                              {costs[i].mpg.combined} {costs[i].mpg.electric ? "MPGe" : "mpg"}
                              {costs[i].mpg.gap > 0 && `, ${costs[i].mpg.year} rating`}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Value loss + fuel a year</td>
                      {(() => {
                        const tot = rows.map((r, i) => (costs[i]?.loss != null && costs[i]?.fuel != null ? costs[i].loss + costs[i].fuel : null));
                        const best = tot.filter((v) => v != null).length > 1 ? Math.min(...tot.filter((v) => v != null)) : null;
                        return rows.map((r, i) => (
                          <td key={i} className={best != null && tot[i] === best ? "cmp-best" : ""}>
                            {tot[i] != null ? money(tot[i]) : "—"}
                            {best != null && tot[i] === best && <span className="small"> · least</span>}
                          </td>
                        ));
                      })()}
                    </tr>
                    <tr>
                      <td>How sure</td>
                      {rows.map((r, i) => (
                        <td key={i} className="small">
                          {r.result.collector
                            ? "Not reliable: collector or exotic car, today's ads ask far more (see Value my car)"
                            : r.result.mode === "retention"
                            ? "Rough: few or no listings of this model"
                            : `${(r.result.support?.listings ?? 0).toLocaleString()} listings of this model${r.result.year_warning ? `, none from ${r.car.year}` : ""}`}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="muted small">
                Fuel uses each model year's EPA rating (median across trims) at the miles and prices above (defaults: AAA's mid-December 2026 averages; public charging for
                electric cars, which costs more than charging at home). Value loss for that row is at the same miles for every car. Insurance, repairs and financing aren't included.
              </p>
              {projected.length > 0 && (
                <>
                  <Kicker>Value over the next five years</Kicker>
                  <Suspense fallback={<div className="chart-loading" />}>
                    <CompareChart cars={projected.map((r) => ({ ...r, name: r.name }))} currentYear={meta.current_year} />
                  </Suspense>
                </>
              )}
              <p className="muted small">
                Same model as Value my car, at today's market level, held there for the projections. The chart and "Loses per year" put each car's future miles at its own pace so far (the value-loss-plus-fuel row above uses the same miles for every car). "Loses per year" is the drop from now to five years out, divided by five.
                {projected.length < rows.length && " Collector and exotic cars are left out of the projections: they don't follow the depreciation the model learned."}
              </p>
              <div className="row gap wrap">
                <button className="btn btn-line" type="button" onClick={share}>
                  Share this comparison
                </button>
              </div>
              {copied && <p className="small share-msg">{copied}</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}

// small Commons photo of the model (nearest model year) above each column; nothing when we have none
function CmpPhoto({ car }) {
  const p = useModelPhoto(car);
  const [failed, setFailed] = useState("");
  if (!p?.url || failed === p.url) return null;
  return <img className="cmp-photo" src={p.url} alt="" loading="lazy" title="Similar car · Wikimedia Commons" onError={() => setFailed(p.url)} />;
}
