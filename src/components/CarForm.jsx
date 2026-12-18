import { useEffect, useState } from "react";
import { api, makeName, title } from "../lib/api";

export const STATES = "al ak az ar ca co ct dc de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy".split(" ");

// Shared by "Value my car" and "Add a listing". `value` holds the API's CarInputs fields.
// Family key used by the menus: "C-HR" -> "c hr"
export const famKey = (s) => String(s || "").toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();

// Shared by "Value my car" and "Add a listing". `value` holds the API's CarInputs fields.
// Year -> Make -> Model -> Trim: each list only shows what was actually sold that year
// (from the years each model and trim shows up in our listings).
// compact: just year, make, model, trim, mileage and condition (used by Compare)
export default function CarForm({ meta, value, onChange, extra, openMore = false, compact = false }) {
  const [makes, setMakes] = useState(meta.manufacturers);
  const [models, setModels] = useState(null);
  const [years, setYears] = useState(null);
  const [defaults, setDefaults] = useState({});
  const [more, setMore] = useState(false);
  const [typing, setTyping] = useState(false);
  const [newPrice, setNewPrice] = useState(null);
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const yearList = [];
  for (let y = meta.current_year + 1; y >= 1992; y--) yearList.push(y);

  useEffect(() => {
    api("/vehicles/makes", { params: value.year ? { year: value.year } : {} })
      .then((m) => setMakes(m.length ? m : meta.manufacturers))
      .catch(() => setMakes(meta.manufacturers));
  }, [value.year, meta.manufacturers]);

  useEffect(() => {
    setModels(null);
    if (!value.manufacturer) return;
    let live = true;
    api("/vehicles/models", { params: { make: value.manufacturer, ...(value.year ? { year: value.year } : {}) } })
      .then((r) => live && setModels(r.models))
      .catch(() => live && setModels([]));
    return () => {
      live = false;
    };
  }, [value.manufacturer, value.year]);

  // When the year changes, keep the model if it existed that year; match spellings like "silverado 1500".
  const current = models?.find((m) => famKey(m.label) === famKey(value.model) || famKey(m.label) === famKey(value.family));
  useEffect(() => {
    if (current && current.label !== value.model) onChange({ ...value, model: current.label, family: "" });
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setYears(null);
    if (!value.manufacturer || !value.model) return;
    let live = true;
    const t = setTimeout(() => {
      api("/vehicles/years", { params: { make: value.manufacturer, model: value.model, ...(value.trim ? { trim: value.trim } : {}) } })
        .then((r) => live && setYears(r))
        .catch(() => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [value.manufacturer, value.model, value.trim]);

  useEffect(() => {
    if (!value.manufacturer) return;
    api("/defaults", { params: { make: value.manufacturer, model: value.model || "" } }).then(setDefaults).catch(() => setDefaults({}));
  }, [value.manufacturer, value.model]);

  // price when new for this year/make/model, shown as the placeholder of the optional MSRP field
  useEffect(() => {
    setNewPrice(null);
    if (!value.manufacturer || !value.model || !value.year) return;
    let live = true;
    const model = value.trim && !String(value.model).toLowerCase().includes(String(value.trim).toLowerCase()) ? `${value.model} ${value.trim}` : value.model;
    api("/new-price", { params: { make: value.manufacturer, model, year: value.year } })
      .then((r) => live && setNewPrice(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [value.manufacturer, value.model, value.trim, value.year]);
  const exotic = years?.source === "new-price" || (!!value.manufacturer && !meta.manufacturers.includes(value.manufacturer));
  const showMore = more || openMore || (exotic && !newPrice);

  const auto = (k) => (defaults[k] != null ? `Auto · ${title(String(defaults[k]))}` : "Auto");
  const trims = current?.trims || [];
  const notThatYear = value.year && years?.years?.length && !years.years.includes(Number(value.year));
  const missing = value.model && models && !current && !typing;

  return (
    <div className="form">
      <div className="grid4">
        <label>
          <span>Year</span>
          <select value={value.year || ""} onChange={set("year")} required>
            <option value="">Year</option>
            {yearList.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Make</span>
          <select value={value.manufacturer || ""} onChange={(e) => onChange({ ...value, manufacturer: e.target.value, model: "", trim: "", family: "" })} required>
            <option value="">Make</option>
            {[...new Set([...makes, ...(value.manufacturer ? [value.manufacturer] : [])])].map((m) => (
              <option key={m} value={m}>
                {makeName(m)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Model</span>
          {typing ? (
            <input value={value.model || ""} onChange={set("model")} placeholder="Type the model" required autoFocus />
          ) : (
            <select
              value={current?.label || value.model || ""}
              onChange={(e) => (e.target.value === "__other" ? setTyping(true) : onChange({ ...value, model: e.target.value, trim: "", family: "" }))}
              disabled={!value.manufacturer}
              required
            >
              <option value="">{!value.manufacturer ? "Pick a make first" : models ? "Model" : "Loading…"}</option>
              {missing && <option value={value.model}>{title(value.model)}</option>}
              {(models || []).map((m) => (
                <option key={m.key} value={m.label}>
                  {m.label}
                </option>
              ))}
              {value.manufacturer && <option value="__other">Not listed…</option>}
            </select>
          )}
        </label>
        <label>
          <span>Trim · optional</span>
          <select value={value.trim || ""} onChange={set("trim")} disabled={!trims.length}>
            <option value="">{trims.length ? "Not sure / base" : "—"}</option>
            {trims.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      {(years?.label || missing) && (
        <p className={`hint ${notThatYear || missing ? "warn" : ""}`}>
          {missing && exotic
            ? `We don't have the ${makeName(value.manufacturer)} ${title(value.model)} in our data. Add its price when new below and we'll still estimate.`
            : missing
            ? `Our listings don't include a ${value.year} ${makeName(value.manufacturer)} ${title(value.model)}. Pick the closest model, or keep it and we'll still estimate.`
            : notThatYear
              ? `Our listings only have the ${makeName(value.manufacturer)} ${value.model}${value.trim ? ` ${value.trim}` : ""} for ${years.label}. We'll still estimate a ${value.year}.`
              : `${makeName(value.manufacturer)} ${value.model}${value.trim ? ` ${value.trim}` : ""} · model years ${years.label}${years.source === "new-price" ? " (from new-price data; few or no listings, so the estimate leans on its price when new)" : ""}`}
        </p>
      )}
      <div className="grid3">
        <label>
          <span>Mileage</span>
          <input type="number" min="0" max="400000" step="1" value={value.odometer ?? ""} onChange={set("odometer")} placeholder="e.g. 65000" required />
        </label>
        <label>
          <span>Condition</span>
          <select value={value.condition || ""} onChange={set("condition")}>
            <option value="">Not sure</option>
            {meta.conditions.filter((c) => c !== "unknown").map((c) => (
              <option key={c} value={c}>
                {title(c)}
              </option>
            ))}
          </select>
        </label>
        {!compact && <label>
          <span>State</span>
          <select value={value.state || ""} onChange={set("state")}>
            <option value="">Not sure</option>
            {STATES.map((s) => (
              <option key={s} value={s}>
                {s.toUpperCase()}
              </option>
            ))}
          </select>
        </label>}
      </div>

      {!compact && <>
      <fieldset className="crash">
        <legend>Crash history</legend>
        <div className="seg">
          {[
            ["unknown", "Not sure"],
            ["none", "No reported accidents"],
            ["minor", "Minor, repaired"],
            ["major", "Major / frame damage"],
          ].map(([k, l]) => (
            <button
              type="button"
              key={k}
              className={value.accident_history === k ? "on" : ""}
              onClick={() =>
                onChange({
                  ...value,
                  accident_history: k,
                  title_status: k === "major" && (!value.title_status || value.title_status === "clean") ? "rebuilt" : k !== "major" && value.title_status === "rebuilt" ? "clean" : value.title_status,
                })
              }
            >
              {l}
            </button>
          ))}
        </div>
        <label className="inline">
          <span>Title status</span>
          <select value={value.title_status || "clean"} onChange={set("title_status")}>
            {meta.title_statuses.filter((c) => c !== "unknown").map((c) => (
              <option key={c} value={c}>
                {title(c)}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          {value.accident_history ? meta.accident_hints[value.accident_history] + " " : ""}
          Our training data has no accident field, so crash history reaches the price through title status and condition.
        </p>
      </fieldset>

      <button type="button" className="link" onClick={() => setMore(!more)}>
        {showMore ? "− Fewer details" : "+ More details (optional; we fill these in from the model if blank)"}
      </button>
      {showMore && (
        <div className="grid3">
          <label className="span3">
            <span>Price when new (MSRP) · optional</span>
            <input
              type="number"
              min="1000"
              step="1"
              value={value.msrp ?? ""}
              onChange={set("msrp")}
              placeholder={newPrice ? `Auto · $${newPrice.price.toLocaleString()} (${newPrice.year} base price)` : exotic ? "Needed for this car, e.g. 240000" : "e.g. 32000"}
            />
            <small className="hint">
              {newPrice
                ? "From our new-price data. Enter the sticker price if you know it (options can add a lot on exotics)."
                : exotic
                  ? "We don't have this car's price when new. Add it and we'll estimate from how much similar cars keep."
                  : "Helps most for rare and exotic cars, where we have few listings."}
            </small>
          </label>
          {[
            ["type", "Body type", meta.vocab.type],
            ["drive", "Drive", meta.vocab.drive],
            ["fuel", "Fuel", meta.vocab.fuel],
            ["transmission", "Transmission", meta.vocab.transmission],
            ["paint_color", "Color", meta.vocab.paint_color],
          ].map(([k, label, opts]) => (
            <label key={k}>
              <span>{label}</span>
              <select value={value[k] || ""} onChange={set(k)}>
                <option value="">{auto(k)}</option>
                {opts.filter((o) => o !== "unknown").map((o) => (
                  <option key={o} value={o}>
                    {title(o)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            <span>Cylinders</span>
            <input type="number" min="2" max="16" value={value.cylinders ?? ""} onChange={set("cylinders")} placeholder={auto("cylinders")} />
          </label>
        </div>
      )}
      </>}
      {extra}
    </div>
  );
}

export function cleanInputs(v) {
  const out = {};
  for (const [k, val] of Object.entries(v)) {
    if (val === "" || val == null || k === "family") continue; // family only helps the form match a photo guess
    out[k] = ["year", "odometer", "cylinders", "asking_price", "price", "miles_per_year_future", "msrp"].includes(k) ? Number(val) : val;
  }
  return out;
}
