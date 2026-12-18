// Valuation inputs <-> URL query strings, so valuations and comparisons can be shared or reopened.
export const SHARE = [
  ["year", "year"], ["make", "manufacturer"], ["model", "model"], ["trim", "trim"], ["odometer", "odometer"],
  ["condition", "condition"], ["title", "title_status"], ["state", "state"], ["accident", "accident_history"],
  ["type", "type"], ["drive", "drive"], ["fuel", "fuel"], ["transmission", "transmission"], ["color", "paint_color"],
  ["cylinders", "cylinders"], ["msrp", "msrp"],
];

export function carFromParams(params) {
  const car = { title_status: "clean", accident_history: "unknown" };
  for (const [p, k] of SHARE) if (params.get(p)) car[k] = params.get(p);
  return car;
}

// "year=2016&make=honda&…&go=1" for /value
export function valueQuery(car, asking) {
  const q = new URLSearchParams();
  for (const [p, k] of SHARE) if (car[k] != null && car[k] !== "") q.set(p, car[k]);
  if (asking) q.set("asking", asking);
  q.set("go", "1");
  return q.toString();
}

// one "c" per car (year|make|model|trim|mileage|condition) for /compare
// new keys go at the end so older links still read correctly
export const COMPARE_KEYS = ["year", "manufacturer", "model", "trim", "odometer", "condition", "title_status", "state", "type", "drive", "fuel", "transmission", "paint_color", "cylinders", "msrp"];
export const compareParam = (c) => COMPARE_KEYS.map((k) => c[k] ?? "").join("|");
export function compareQuery(cars) {
  const q = new URLSearchParams(cars.map((c) => ["c", compareParam(c)]));
  q.set("go", "1");
  return q.toString();
}
