import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CatalogFeed } from "../components/Feeds";
import { Display, Kicker } from "../components/ui";
import { api, makeName, title } from "../lib/api";

const BUDGETS = [
  ["", "Any price"],
  ["10000", "Under $10k"],
  ["20000", "Under $20k"],
  ["30000", "Under $30k"],
  ["50000", "Under $50k"],
];

// mode "shop": every listing.  mode "deals": only cars priced under our estimate, biggest savings first.
export default function Shop({ user, mode = "shop" }) {
  const deals = mode === "deals";
  const [params, setParams] = useSearchParams();
  const [facets, setFacets] = useState(null);
  const [total, setTotal] = useState(null);
  const f = Object.fromEntries(params.entries());
  const setF = (k, v) => {
    const next = new URLSearchParams(params);
    v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    api("/catalog/facets").then(setFacets).catch(() => {});
  }, []);
  // only options that have listings, alphabetical by the name shown (Land Rover is stored as "rover")
  const opts = (k, name) =>
    Object.keys(facets?.[k] || {})
      .map((v) => [v, name(v)])
      .sort((a, b) => a[1].localeCompare(b[1]));

  const query = {
    make: f.make, type: f.type, color: f.color, family: f.family, q: f.q, max_price: f.max_price, max_miles: f.max_miles, min_year: f.min_year,
    deal: deals ? f.deal || "good" : f.deal, sane: deals, sort: f.sort || "savings",
  };
  const filtered = Object.keys(f).some((k) => k !== "sort");

  return (
    <div className="page wide">
      <Kicker>{deals ? "2021 ads priced under what our model expects" : "4,810 real 2021 ads, priced by our model"}</Kicker>
      <Display>{deals ? "Best deals" : "Listings"}</Display>
      {f.family && (
        <button className="chip on family-chip" onClick={() => setF("family", "")}>
          {f.family.replace("|", " ")} ✕
        </button>
      )}
      {deals && <p className="lede">Each car's asking price compared with our estimate, biggest savings first. Prices that look too good to be real are left out.</p>}
      <div className="banner small">
        These are 4,810 Craigslist ads from April–May 2021, kept to show how the model rates real asking prices. They aren't for sale, and photos show the model, not the
        actual car.
      </div>

      <div className="filters" key={deals + params.toString()}>
        <div className="search">
          <svg viewBox="0 0 24 24" width="16" height="16"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2" /></svg>
          <input aria-label="Search models" placeholder="Search models: civic, tacoma, 3 series…" defaultValue={f.q || ""} onKeyDown={(e) => e.key === "Enter" && setF("q", e.target.value.trim())} onBlur={(e) => e.target.value.trim() !== (f.q || "") && setF("q", e.target.value.trim())} />
        </div>
        <div className="filter-row">
          <select aria-label="Make" value={f.make || ""} onChange={(e) => setF("make", e.target.value)}>
            <option value="">All makes</option>
            {opts("make", makeName).map(([m, n]) => (
              <option key={m} value={m}>
                {n}
              </option>
            ))}
          </select>
          <select aria-label="Body type" value={f.type || ""} onChange={(e) => setF("type", e.target.value)}>
            <option value="">All body styles</option>
            {opts("type", (t) => (t === "suv" || t === "SUV" ? "SUV" : title(t))).map(([t, n]) => (
              <option key={t} value={t}>
                {n}
              </option>
            ))}
          </select>
          <select aria-label="Color" value={f.color || ""} onChange={(e) => setF("color", e.target.value)}>
            <option value="">Any color</option>
            {opts("color", title).map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </select>
          {!deals && (
            <>
              <input type="number" placeholder="Max miles" defaultValue={f.max_miles || ""} onBlur={(e) => setF("max_miles", e.target.value)} onKeyDown={(e) => e.key === "Enter" && setF("max_miles", e.target.value)} />
              <input type="number" placeholder="Min year" defaultValue={f.min_year || ""} onBlur={(e) => setF("min_year", e.target.value)} onKeyDown={(e) => e.key === "Enter" && setF("min_year", e.target.value)} />
              <select aria-label="Deal" value={f.deal || ""} onChange={(e) => setF("deal", e.target.value)}>
                <option value="">Any price vs. estimate</option>
                <option value="great">Great deals</option>
                <option value="good">Good deals or better</option>
                <option value="fair">Typical price</option>
                <option value="over">High or overpriced</option>
              </select>
              <select aria-label="Sort by" value={f.sort || "savings"} onChange={(e) => setF("sort", e.target.value)}>
                <option value="savings">Biggest savings</option>
                <option value="price">Lowest price</option>
                <option value="price_desc">Highest price</option>
                <option value="newest">Newest model year</option>
                <option value="miles">Lowest miles</option>
                <option value="added">Recently added</option>
              </select>
            </>
          )}
        </div>
        <div className="chips">
          {BUDGETS.map(([v, l]) => (
            <button key={l} className={`chip ${(f.max_price || "") === v ? "on" : ""}`} onClick={() => setF("max_price", v)}>
              {l}
            </button>
          ))}
          {deals && (
            <>
              <span className="chip-sep" />
              <button className={`chip ${(f.deal || "good") === "good" ? "on" : ""}`} onClick={() => setF("deal", "")}>
                Good or better
              </button>
              <button className={`chip ${f.deal === "great" ? "on" : ""}`} onClick={() => setF("deal", "great")}>
                Great deals only
              </button>
            </>
          )}
        </div>
      </div>
      <div className="result-line">
        <span>{total != null ? `${total.toLocaleString()} cars` : " "}</span>
        {filtered && (
          <button className="link" onClick={() => setParams(new URLSearchParams())}>
            Clear filters
          </button>
        )}
      </div>
      <CatalogFeed user={user} params={query} onTotal={setTotal} empty="No cars match. Try widening the filters." />
    </div>
  );
}
