// The buy/sell worksheet math (src/lib/dealMath.js), checked against hand-worked numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buyCost, monthlyPayment, sellNet } from "../src/lib/dealMath.js";

test("loan payment matches the standard amortization formula", () => {
  // $20,000 at 6% APR for 60 months is $386.66 a month
  assert.equal(Math.round(monthlyPayment(20000, 6, 60) * 100) / 100, 386.66);
  assert.equal(monthlyPayment(12000, 0, 48), 250); // no interest: plain division
  assert.equal(monthlyPayment(12000, 5, ""), 0); // no term, no payment
});

test("out-the-door cost adds fees, tax and registration; the down payment only lowers what's financed", () => {
  const r = buyCost({ price: "18,000", fees: "699", taxPct: "3", registration: "100", down: "2,000", aprPct: "", months: "" });
  assert.equal(r.tax, 540);
  assert.equal(r.total, 19339);
  assert.equal(r.financed, 17339);
  assert.equal(r.monthly, 0);
});

test("selling: what's left after the loan and costs, or what you'd still owe", () => {
  assert.deepEqual(sellNet({ price: "17,000", payoff: "9,500", costs: "200" }), { net: 7300, owe: 0 });
  assert.deepEqual(sellNet({ price: "12,000", payoff: "14,000", costs: "0" }), { net: -2000, owe: 2000 });
});
