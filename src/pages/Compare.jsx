import { Suspense, lazy, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CarForm, { cleanInputs } from "../components/CarForm";
import { Display, Kicker } from "../components/ui";
import { api, carName, getMeta, money, warmPriceModel } from "../lib/api";
import { COMPARE_KEYS, compareQuery } from "../lib/share";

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
  const cheapest = rows.length > 1 ? Math.min(...rows.map((r) => r.perYear)) : null;

  return (
    <div className="page">
      <Kicker>Compare</Kicker>
      <Display>Compare cars</Display>
      <p className="lede">Put two or three cars side by side: what each is worth now, what it cost new, and how much value it's likely to lose over the next five years.</p>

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
              <div className="table-wrap">
                <table className="table cmp-table">
                  <thead>
                    <tr>
                      <th />
                      {rows.map((r, i) => (
                        <th key={i}>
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
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Likely range</td>
                      {rows.map((r, i) => (
                        <td key={i}>
                          {money(r.result.low)}–{money(r.result.high)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Price when new</td>
                      {rows.map((r, i) => (
                        <td key={i}>{r.result.new_price ? `${money(r.result.new_price.price)} · keeps ${Math.round(r.result.new_price.kept)}%` : "—"}</td>
                      ))}
                    </tr>
                    <tr>
                      <td>In {rows[0].years} years</td>
                      {rows.map((r, i) => (
                        <td key={i}>
                          {money(r.end.value)} <span className="muted small">at {Math.round(r.end.odometer / 1000)}k mi</span>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>Loses per year</td>
                      {rows.map((r, i) => (
                        <td key={i} className={cheapest != null && r.perYear === cheapest ? "cmp-best" : ""}>
                          {money(r.perYear)}
                          {cheapest != null && r.perYear === cheapest && <span className="small"> · least</span>}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>How sure</td>
                      {rows.map((r, i) => (
                        <td key={i} className="small">
                          {r.result.mode === "retention" ? "Rough: few or no listings of this model" : "From listings of this model"}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              <Kicker>Value over the next five years</Kicker>
              <Suspense fallback={<div className="chart-loading" />}>
                <CompareChart cars={rows.map((r) => ({ ...r, name: r.name }))} currentYear={meta.current_year} />
              </Suspense>
              <p className="muted small">
                Same model as Value my car: 2021 Craigslist prices, future miles at each car's own pace so far. "Loses per year" is the drop from now to five years out, divided by five.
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
