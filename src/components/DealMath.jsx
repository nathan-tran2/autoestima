import { useState } from "react";
import { money } from "../lib/api";
import { buyCost, sellNet } from "../lib/dealMath";

// "What it costs to buy it" and "what selling leaves you", from the user's own numbers. Prices start at
// the asking price (or our estimate) and the private-sale figure; everything else is left for them to fill
// in, since fees, taxes and loan terms depend on their state and lender.
function Field({ label, value, onChange, placeholder, suffix }) {
  return (
    <label className="dm-field">
      <span>{label}</span>
      <span className="dm-input">
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
        {suffix && <i>{suffix}</i>}
      </span>
    </label>
  );
}

export default function DealMath({ buyPrice, sellPrice }) {
  const [mode, setMode] = useState("buy");
  const [b, setB] = useState({ price: buyPrice ? String(Math.round(buyPrice)) : "", fees: "", taxPct: "", registration: "", down: "", aprPct: "", months: "" });
  const [s, setS] = useState({ price: sellPrice ? String(Math.round(sellPrice / 50) * 50) : "", payoff: "", costs: "" });
  const setb = (k) => (v) => setB((o) => ({ ...o, [k]: v }));
  const sets = (k) => (v) => setS((o) => ({ ...o, [k]: v }));
  const buy = buyCost(b);
  const sell = sellNet(s);
  return (
    <div className="deal-math">
      <div className="seg" role="tablist" aria-label="Buying or selling">
        <button type="button" role="tab" aria-selected={mode === "buy"} className={mode === "buy" ? "on" : ""} onClick={() => setMode("buy")}>
          Buying it
        </button>
        <button type="button" role="tab" aria-selected={mode === "sell"} className={mode === "sell" ? "on" : ""} onClick={() => setMode("sell")}>
          Selling it
        </button>
      </div>
      {mode === "buy" ? (
        <>
          <div className="dm-grid">
            <Field label="Price" value={b.price} onChange={setb("price")} placeholder="18,900" />
            <Field label="Dealer and doc fees" value={b.fees} onChange={setb("fees")} placeholder="0" />
            <Field label="Sales tax" value={b.taxPct} onChange={setb("taxPct")} placeholder="your state's rate" suffix="%" />
            <Field label="Title and registration" value={b.registration} onChange={setb("registration")} placeholder="0" />
            <Field label="Down payment" value={b.down} onChange={setb("down")} placeholder="0" />
            <Field label="Annual interest rate (APR)" value={b.aprPct} onChange={setb("aprPct")} placeholder="from your lender" suffix="%" />
            <Field label="Loan length" value={b.months} onChange={setb("months")} placeholder="60" suffix="mo" />
          </div>
          <div className="dm-out">
            <div>
              <div className="label">Out the door</div>
              <div className="num-lg">{money(Math.round(buy.total))}</div>
              {buy.tax > 0 && <div className="muted small">includes {money(Math.round(buy.tax))} tax</div>}
            </div>
            {buy.monthly > 0 && (
              <>
                <div>
                  <div className="label">Estimated monthly payment</div>
                  <div className="num-lg">{money(Math.round(buy.monthly))}</div>
                  <div className="muted small">on {money(Math.round(buy.financed))} financed</div>
                </div>
                <div>
                  <div className="label">With interest</div>
                  <div className="num-lg">{money(Math.round(buy.allIn))}</div>
                  <div className="muted small">{money(Math.round(buy.interest))} of it interest</div>
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="dm-grid">
            <Field label="Sale price" value={s.price} onChange={sets("price")} placeholder="17,000" />
            <Field label="Loan payoff left" value={s.payoff} onChange={sets("payoff")} placeholder="0" />
            <Field label="Selling costs (ads, detailing, inspection)" value={s.costs} onChange={sets("costs")} placeholder="0" />
          </div>
          <div className="dm-out">
            <div>
              <div className="label">{sell.owe ? "You'd still owe" : "You'd keep"}</div>
              <div className="num-lg">{money(Math.round(sell.owe || sell.net))}</div>
              {sell.owe > 0 && <div className="muted small">the loan is more than the sale brings, so you'd pay the difference to the lender</div>}
            </div>
          </div>
        </>
      )}
      <p className="muted small">Your numbers only: fees, tax and loan terms depend on your state and lender, so we don't guess them. The payment is a standard fixed-rate estimate, not a financing quote. Nothing you type leaves your browser.</p>
    </div>
  );
}
