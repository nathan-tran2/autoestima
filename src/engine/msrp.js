// New-car price lookup: the base MSRP of a model in a given year (Car Features and MSRP dataset,
// 2001-2017). Same matching rules as model/msrp_join.py, which attached these prices for training.

const MAKE = { "mercedes-benz": "mercedes benz", "land rover": "land rover", rover: "land rover", "alfa-romeo": "alfa romeo", "aston-martin": "aston martin" };
export const normName = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Candidate spellings of a Craigslist model name in the MSRP dataset's naming.
function rewrite(mk, m) {
  const out = [m];
  if (mk === "bmw") out.push(m.replace(/^(\d)(\d\d)\w*/, "$1 series"));
  if (mk === "mercedes benz") {
    const x = m.match(/^(ml|gl[a-z]?|cl[a-z]?|sl[a-z]?|[a-z]{1,3})\s?(\d{2,3})/);
    if (x) out.push(`${x[1] === "ml" ? "m" : x[1]} class`);
  }
  if (mk === "chevrolet" && m.startsWith("silverado") && !/[23]500/.test(m)) out.push("silverado 1500");
  if (mk === "gmc" && m.startsWith("sierra") && !/[23]500/.test(m)) out.push("sierra 1500");
  if (mk === "dodge" && m.startsWith("1500")) return ["ram pickup 1500"];
  if (mk === "mini" && /^(countryman|clubman|paceman|convertible|coupe|roadster)\b/.test(m)) out.push(`cooper ${m}`);
  if (mk === "mini" && /^hardtop\b/.test(m)) out.push("cooper");
  if (mk === "mazda") {
    out.push(m.replace(/^mazda\s?(\d)/, "$1"));
    if (m.includes("miata") || m.startsWith("mx 5")) out.push("mx 5 miata");
  }
  out.push(m.replace(/^([a-z]+)(\d)/, "$1 $2"));
  return out;
}

export class NewPrice {
  constructor(table) {
    this.by = table; // make -> model -> {year: price}
    this.toks = {};
    for (const [mk, models] of Object.entries(table))
      this.toks[mk] = Object.keys(models)
        .map((md) => [md.split(" "), md])
        .sort((a, b) => b[0].length - a[0].length);
  }

  match(make, model) {
    let mk = MAKE[make] ?? normName(make);
    if (mk === "ram") mk = "dodge";
    for (const m of rewrite(mk, normName(model))) {
      const r = this._match(mk, m);
      if (r) return r;
    }
    return null;
  }

  _match(mk, m) {
    let t = m.split(" ");
    if (mk === "land rover" && !m.startsWith("range rover") && t[0] === "range") m = "range rover " + m.slice(6);
    if (mk === "land rover" && ["sport", "evoque", "velar"].includes(m.split(" ")[0])) m = "range rover " + m;
    if (!(mk in this.toks)) return null;
    t = m.split(" ");
    for (const [mt, md] of this.toks[mk]) if (mt.every((w, i) => t[i] === w)) return [mk, md];
    const j = t.join("");
    for (const [mt, md] of this.toks[mk]) {
      const c = mt.join("");
      if (c.length >= 2 && j.startsWith(c)) return [mk, md];
    }
    return null;
  }

  // {price, gap (years between the car and the nearest priced year), year}
  price(key, year) {
    if (!key || !Number.isFinite(year)) return null;
    const ys = Object.keys(this.by[key[0]][key[1]]).map(Number);
    let best = ys[0];
    for (const y of ys) {
      const d = Math.abs(y - year), bd = Math.abs(best - year);
      if (d < bd || (d === bd && y > best)) best = y;
    }
    return { price: this.by[key[0]][key[1]][best], gap: Math.abs(best - year), year: best };
  }

  lookup(make, model, year) {
    const key = this.match(make, model);
    const p = this.price(key, Number(year));
    return p && { ...p, make: key[0], model: key[1] };
  }
}
