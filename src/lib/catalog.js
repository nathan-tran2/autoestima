// Shop filters and sorts, and the home page's lineup and hero deals. Pure functions over listing
// rows, so model/build_home.mjs can precompute the home page's share (public/data/home.json) and
// the home page doesn't have to download all 4,810 listings (about 370 KB) to show 2 deals and a lineup.
import { believable } from "../engine/recommend.js";

export const SORTS = { savings: ["deal_gap", false], deal: ["deal_ratio", true], price: ["price", true], price_desc: ["price", false], newest: ["year", false], miles: ["odometer", true], added: ["id", false] };
const DEAL_GROUPS = { great: ["S", "A"], good: ["S", "A", "B"], fair: ["C"], over: ["D", "F"] }; // "over": high or overpriced
const TYPE_GROUP = { truck: ["truck", "pickup"] };

// the home page's two featured deals
export const HERO = { sort: "savings", sane: true, min_price: 8000, page_size: 2 };
export const HERO_KEEP = 12; // static listings kept in home.json for the hero (any number >= page_size gives the same two)

export function filterListings(rows, f) {
  const n = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
  const tiers = DEAL_GROUPS[f.deal || ""];
  const types = f.type ? TYPE_GROUP[f.type] || [f.type] : null;
  const q = f.q ? String(f.q).toLowerCase() : null;
  return rows.filter(
    (r) =>
      (!f.make || r.manufacturer === f.make) &&
      (!types || types.includes(r.body)) &&
      (!f.color || r.paint_color === f.color) &&
      (!q || r.model.includes(q) || `${r.manufacturer} ${r.model}`.includes(q)) &&
      (!f.family || r.family === f.family) &&
      (n(f.min_price) == null || r.price >= n(f.min_price)) &&
      (n(f.max_price) == null || r.price <= n(f.max_price)) &&
      (n(f.max_miles) == null || (r.odometer ?? 0) <= n(f.max_miles)) &&
      (n(f.min_year) == null || (r.year ?? 0) >= n(f.min_year)) &&
      (!tiers || tiers.includes(r.deal_tier)) &&
      (!f.seller || (f.seller === "me" && r.source === "user")) &&
      (!(f.sane === true || f.sane === "true") || believable(r))
  );
}

// filter, sort (ties by id, so the order is total) and page
export function catalogOf(all, p = {}) {
  const [col, asc] = SORTS[p.sort] || SORTS.savings;
  const rows = filterListings(all, p);
  // sorting by savings or deal: odd prices (far off our estimate, no mileage) go last, not first
  const firstBelievable = p.sort === "savings" || p.sort === "deal" || !p.sort;
  rows.sort((a, b) => {
    if (firstBelievable) {
      const d = Number(believable(b)) - Number(believable(a));
      if (d) return d;
    }
    const x = a[col], y = b[col];
    if (x == null && y == null) return a.id - b.id;
    if (x == null) return 1;
    if (y == null) return -1;
    return (asc ? x - y : y - x) || a.id - b.id;
  });
  const size = Math.min(Math.max(Number(p.page_size) || 24, 1), 60);
  const start = Math.max(Number(p.page) || 0, 0) * size;
  return { items: rows.slice(start, start + size), total: rows.length };
}

const LINEUP = [
  ["suv", "SUVs", ["SUV"]],
  ["sedan", "Sedans", ["sedan"]],
  ["truck", "Trucks", ["truck", "pickup"]],
  ["coupe", "Coupes & Convertibles", ["coupe", "convertible"]],
  ["hatch", "Hatchbacks & Wagons", ["hatchback", "wagon"]],
  ["van", "Vans & Minivans", ["van", "mini-van"]],
];
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const quantile = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
};
const mode = (a) => {
  const c = {};
  a.forEach((x) => (c[x] = (c[x] || 0) + 1));
  return Object.entries(c).sort((x, y) => y[1] - x[1])[0]?.[0];
};

// "Explore the lineup": the most-listed models of each body style, from the static listings only
export function buildLineup(listings, per = 12) {
  const rows = listings.filter((r) => believable(r) && r.family && !/\|(Unknown|Other)$/.test(r.family));
  const byFam = {};
  rows.forEach((r) => (byFam[r.family] ||= []).push(r));
  const out = [];
  for (const [key, label, bodies] of LINEUP) {
    const fams = Object.entries(byFam).filter(([, g]) => bodies.includes(mode(g.map((r) => r.body))));
    const models = fams
      .filter(([, g]) => g.length >= 3)
      .map(([fam, g]) => {
        const [make, name] = fam.split("|");
        return {
          family: fam, make, name, manufacturer: g[0].manufacturer, model: mode(g.map((r) => r.model)), body: mode(g.map((r) => r.body)),
          count: g.length, price: median(g.map((r) => r.price)), from: quantile(g.map((r) => r.price), 0.1), estimate: median(g.map((r) => r.estimate)),
          years: [Math.min(...g.map((r) => r.year)), Math.max(...g.map((r) => r.year))], great: g.filter((r) => ["S", "A"].includes(r.deal_tier)).length,
          photo: (g.find((r) => r.photo_exact) || g[0]).photo,
        };
      })
      .sort((a, b) => b.count - a.count);
    if (models.length) out.push({ key, label, count: fams.reduce((s, [, g]) => s + g.length, 0), models: models.slice(0, per) });
  }
  return out;
}

// listings.json rows as the site uses them
export const withGap = (rows) => rows.map((r) => ({ ...r, deal_gap: r.estimate - r.price }));

// what home.json holds: the lineup, and the static listings that can be hero deals
export function buildHome(listings) {
  const rows = withGap(listings);
  return { lineup: buildLineup(rows), hero: catalogOf(rows, { ...HERO, page: 0, page_size: HERO_KEEP }).items };
}
