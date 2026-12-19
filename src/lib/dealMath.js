// The money side of buying or selling, from numbers the user types. Nothing here is estimated: fees, tax
// rates and loan terms differ by state and lender, so the page asks for them instead of assuming.
const num = (x) => {
  const n = Number(String(x ?? "").replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// monthly payment on a fixed-rate loan; 0% APR is plain division
export function monthlyPayment(principal, aprPct, months) {
  const P = num(principal), n = Math.round(num(months));
  if (!P || !n) return 0;
  const r = num(aprPct) / 100 / 12;
  return r ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n;
}

export function buyCost({ price, fees, taxPct, registration, down, aprPct, months }) {
  const p = num(price);
  const tax = (p * num(taxPct)) / 100;
  const total = p + num(fees) + tax + num(registration);
  const financed = Math.max(total - num(down), 0);
  const monthly = monthlyPayment(financed, aprPct, months);
  const n = Math.round(num(months));
  const interest = monthly && n ? Math.max(monthly * n - financed, 0) : 0;
  return { price: p, tax, total, financed, monthly, interest, allIn: total + interest };
}

export function sellNet({ price, payoff, costs }) {
  const net = num(price) - num(payoff) - num(costs);
  return { net, owe: net < 0 ? -net : 0 };
}
