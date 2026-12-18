import { useEffect, useState } from "react";
import { cleanInputs } from "./CarForm";
import { api, money } from "../lib/api";

// Two costs of owning the car that we can estimate: what it loses in value (the model's value now
// vs. in N years at your miles) and fuel (EPA MPG for the model year). Insurance, repairs,
// maintenance, taxes and financing aren't included, and the page says so.
// Fuel defaults: AAA national averages, Dec 2026 (regular $3.42/gal on 12/14; public EV charging
// $0.42/kWh on 12/10). 33.7 kWh = one gallon of gasoline (EPA's MPGe).
const GAS = 3.42;
const KWH = 0.42;

export default function OwnershipCost({ car, result, asking = null }) {
  const [years, setYears] = useState(5);
  const [miles, setMiles] = useState(null);
  const [gas, setGas] = useState(GAS);
  const [kwh, setKwh] = useState(KWH);
  const [mpg, setMpg] = useState(undefined);
  const [myMpg, setMyMpg] = useState(null); // the visitor's own combined MPG, over the EPA median
  const [fv, setFv] = useState(null);

  useEffect(() => {
    setMyMpg(null);
    api("/mpg", { params: { make: car.manufacturer, model: car.model, year: car.year } })
      .then(setMpg)
      .catch(() => setMpg(null));
  }, [car.manufacturer, car.model, car.year]);

  useEffect(() => {
    const t = setTimeout(() => {
      api("/future-value", { method: "POST", body: { inputs: cleanInputs(car), years, mpy: miles } }) // 0 miles a year is a real answer
        .then((v) => {
          setFv(v);
          if (miles == null && v) setMiles(v.miles_per_year);
        })
        .catch(() => setFv(null));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, years, miles]);

  if (!fv) return null;
  const mi = miles != null ? Number(miles) : fv.miles_per_year;
  // what you'd lose is what you pay minus what it's worth later; without an asking price, our estimate stands in
  const paid = asking > 0 ? asking : null;
  const start = paid ?? fv.now;
  // collector and exotic cars: the 2021 depreciation curve doesn't apply, so no value-loss figure
  const noLoss = !!result?.collector;
  const depreciation = noLoss ? 0 : Math.max(start - fv.end, 0);
  let fuel = null;
  const electric = !!mpg?.electric;
  const comb = electric ? mpg.combined : myMpg > 0 ? myMpg : mpg?.combined;
  if (comb) fuel = electric ? (mi * years * 33.7 * kwh) / comb : (mi * years * gas) / comb;
  const total = depreciation + (fuel || 0);
  const r50 = (v) => Math.round(v / 50) * 50;

  return (
    <div className="own">
      <div className="own-inputs">
        <label>
          <span>Years</span>
          <select value={years} onChange={(e) => setYears(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Miles a year</span>
          <input type="number" min="0" max="60000" step="500" value={miles ?? ""} onChange={(e) => setMiles(e.target.value === "" ? null : Number(e.target.value))} />
        </label>
        {!electric && (
          <label>
            <span>MPG (combined)</span>
            <input
              type="number"
              min="1"
              max="150"
              step="1"
              value={myMpg ?? ""}
              placeholder={mpg ? `EPA ${mpg.combined}` : "e.g. 22"}
              onChange={(e) => setMyMpg(e.target.value === "" ? null : Number(e.target.value))}
            />
          </label>
        )}
        {!electric && (
          <label>
            <span>Gas ($/gal)</span>
            <input type="number" min="0" step="0.05" value={gas} onChange={(e) => setGas(Number(e.target.value) || 0)} />
          </label>
        )}
        {mpg && mpg.electric && (
          <label>
            <span>Electricity ($/kWh)</span>
            <input type="number" min="0" step="0.01" value={kwh} onChange={(e) => setKwh(Number(e.target.value) || 0)} />
          </label>
        )}
      </div>
      <div className="own-out">
        <div>
          <div className="label">Loses in value</div>
          <div className="num-lg">{noLoss ? "—" : money(r50(depreciation))}</div>
          <div className="muted small">
            {noLoss ? "can't project it for a collector car" : <>{paid ? `${money(paid)} you'd pay` : `${money(r50(fv.now))} now`} → {money(r50(fv.end))}</>}
          </div>
        </div>
        <div>
          <div className="label">Fuel</div>
          <div className="num-lg">{fuel == null ? "—" : money(r50(fuel))}</div>
          <div className="muted small">
            {!electric && myMpg > 0
              ? `${myMpg} mpg, your number`
              : mpg
                ? mpg.electric
                  ? `${mpg.combined} MPGe combined`
                  : `${mpg.combined} mpg combined (${mpg.city} city / ${mpg.hwy} hwy)${mpg.gap ? `, ${mpg.year} rating` : ""}`
                : "no EPA rating in our data; enter your MPG above"}
          </div>
        </div>
        <div>
          <div className="label">{noLoss ? "Fuel only, per month" : fuel == null ? "Value loss only, per month" : "Together, per month"}</div>
          <div className="num-lg">{money(Math.round(total / (years * 12)))}</div>
          <div className="muted small">{money(r50(total))} over {years === 1 ? "a year" : `${years} years`}</div>
        </div>
      </div>
      <p className="muted small">
        {noLoss ? "Value loss is left out: collector and exotic cars don't follow the 2021 depreciation the model learned. " : <>Value loss runs from {paid ? "the asking price" : "our estimate of today's value"} to our model's estimate after {years === 1 ? "a year" : `${years} years`} at {Number(mi).toLocaleString()} miles a year; </>}Fuel uses {!electric && myMpg > 0 ? "your MPG" : <>the EPA rating of the {mpg ? mpg.year : car.year} model (median across trims)</>} and {mpg?.electric ? "AAA's December 2026 public-charging average; home charging is usually cheaper" : "AAA's mid-December 2026 national average for regular"}.
        Insurance, maintenance, repairs, registration and financing aren't included, so the real cost of owning it is higher.
      </p>
    </div>
  );
}
