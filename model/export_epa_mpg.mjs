// EPA fuel economy for the cost-to-own estimate: fills public/data/mpg.json with fueleconomy.gov's
// ratings for model years the Car Features and MSRP data doesn't cover (2018 on), and adds models it
// doesn't have. Run by .github/workflows/epa-mpg.yml, which downloads the official file:
//   curl -fsSLO https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip && unzip vehicles.csv.zip
//   node model/export_epa_mpg.mjs vehicles.csv public/data/mpg.json
// Table shape (unchanged): make -> model -> year -> [city, highway, electric], names in the MSRP
// data's spelling so the browser's new-price matcher (src/engine/msrp.js) finds them. For electric cars
// city and highway are MPGe. Per make, model and year we keep the median across trims and drivetrains.
import fs from "node:fs";

export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), rows.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  return rows.filter((r) => r.length > 1);
}

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DROP = new Set(["pickup", "2wd", "4wd", "awd", "fwd", "rwd", "ffv", "cab", "chassis"]);
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

// EPA make/base model -> the MSRP data's spelling: "F150 Pickup" -> "f 150", "CR-V" -> "cr v",
// Ram trucks -> dodge "ram pickup 1500" (how msrp.js rewrites a Ram 1500).
export function keyOf(make, baseModel) {
  let mk = norm(make);
  // door counts, body words and "New" that the site's model names don't carry ("Cooper Hardtop 2 door" -> "cooper",
  // "New Wrangler Unlimited" -> "wrangler unlimited")
  let md = norm(baseModel).replace(/\b[2-5] doors?\b/g, " ").replace(/\b(4x4|all4|hardtop)\b/g, " ").replace(/^new /, "");
  md = md.split(" ").filter((w) => w && !DROP.has(w)).join(" ");
  md = md.replace(/^([a-z]+)(\d)/, "$1 $2"); // f150 -> f 150, like msrp.js's last rewrite
  if (mk === "ram" || (mk === "dodge" && /^ram\b/.test(md))) {
    const n = md.match(/\b([1-5]500)\b/);
    if (n) return ["dodge", `ram pickup ${n[1]}`];
    mk = "dodge";
  }
  return [mk, md];
}

// Other names the same EPA rows should also count under, so the site's model names find them:
// "silverado c15" -> "silverado 1500", "tahoe k1500" -> "tahoe", "civic 4dr" -> "civic",
// "330i xdrive" -> "3 series", "c 300 4matic" -> "c class", "rx 350" -> "rx", "model 3 long range" -> "model 3".
// Each alias gets the median over every EPA row that maps to it.
export function aliasesOf(mk, md) {
  const out = new Set();
  let m = md.replace(/\b(quattro|4matic|4motion|[sx]drive\w*|t[5-8]|xfe)\b/g, " ").replace(/\b\d ?dr\b/g, " ");
  if (mk === "chevrolet" || mk === "gmc") {
    m = m.replace(/^(silverado|sierra)( classic)? [ck]15\b/, "$1 1500");
    m = m.replace(/^(tahoe|suburban|yukon|avalanche)( xl)? (?:[ck]1500|[ck]10|1500)\b( xl)?/, (_, a, b, c) => a + (b || c || ""));
  }
  m = m.replace(/\s+/g, " ").trim();
  if (m && m !== md) out.add(m);
  if (mk === "bmw") {
    const x = m.match(/^(\d)(\d\d)\w*/);
    if (x) out.add(`${x[1]} series`);
  }
  if (mk === "mercedes benz") {
    const x = m.match(/^(ml|gl[a-z]?|cl[a-z]?|sl[a-z]?|[a-z]{1,3}) ?(\d{2,3})\b/);
    if (x) out.add(`${x[1] === "ml" ? "m" : x[1]} class`);
    if (x && x[1].length === 3) out.add(x[1]); // "glc 300" -> "glc"
  }
  if (mk === "mazda" && /^mx 5\b/.test(m)) out.add("mx 5 miata");
  if (mk === "subaru" && /^(xv )?crosstrek\b/.test(m)) out.add("xv"), out.add("crosstrek");
  // a model sold only as a hybrid or plug-in still answers to its plain name ("c max hybrid" -> "c max")
  if (/ (hybrid|energi)$/.test(m)) out.add(m.replace(/ (hybrid|energi)$/, ""));
  // a trim after "hybrid" ("camry hybrid le" -> "camry hybrid")
  const h = m.match(/^(.+? hybrid) \w/);
  if (h) out.add(h[1]);
  if (mk === "lexus") {
    const x = m.match(/^([a-z]{2}) \d{3}[a-z]?\b/);
    if (x) out.add(x[1]);
  }
  if (mk === "tesla") {
    const x = m.match(/^model [sx3y]\b/);
    if (x && x[0] !== m) out.add(x[0]);
  }
  out.delete(md);
  return [...out];
}

export function buildEpa(rows) {
  const head = rows[0];
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  // older copies of the file have no baseModel column; their model name ("Wrangler Unlimited 4WD") works
  // once keyOf drops the drivetrain words
  if (!("baseModel" in col) && "model" in col) col.baseModel = col.model;
  for (const h of ["year", "make", "baseModel", "city08", "highway08", "atvType"]) if (!(h in col)) throw new Error(`vehicles.csv has no ${h} column`);
  const groups = new Map(); // "mk|md|year" -> {kind -> [[city, hwy]]}
  for (const r of rows.slice(1)) {
    const year = Number(r[col.year]);
    const city = Number(r[col.city08]), hwy = Number(r[col.highway08]);
    if (!(year >= 2001) || !(city > 0) || !(hwy > 0)) continue;
    const atv = String(r[col.atvType] || "").toLowerCase();
    const kind = atv === "ev" ? "ev" : atv === "hybrid" ? "hybrid" : atv.startsWith("plug") ? "phev" : "gas";
    const [mk, md] = keyOf(r[col.make], r[col.baseModel]);
    if (!mk || !md) continue;
    for (const name of [md, ...aliasesOf(mk, md)]) {
      const k = `${mk}|${name}|${year}`;
      if (!groups.has(k)) groups.set(k, {});
      (groups.get(k)[kind] ||= []).push([city, hwy]);
    }
  }
  const out = {};
  const put = (mk, md, year, list, ev) => {
    ((out[mk] ||= {})[md] ||= {})[year] = [median(list.map((x) => x[0])), median(list.map((x) => x[1])), ev ? 1 : 0];
  };
  for (const [k, kinds] of groups) {
    const [mk, md, year] = k.split("|");
    const names = Object.keys(kinds);
    // the plain name is the gas car when there is one; hybrids and EVs of a gas model get their own name
    // ("camry hybrid", "kona electric"); a model sold only as a hybrid or EV keeps the plain name (Prius, Model 3)
    if (kinds.gas) put(mk, md, year, kinds.gas, false);
    else if (kinds.hybrid && !kinds.ev) put(mk, md, year, kinds.hybrid, false);
    else if (kinds.ev && !kinds.hybrid) put(mk, md, year, kinds.ev, true);
    else if (kinds.phev && names.length === 1) put(mk, md, year, kinds.phev, false);
    if (kinds.hybrid && (kinds.gas || kinds.ev) && !/hybrid/.test(md)) put(mk, `${md} hybrid`, year, kinds.hybrid, false);
    if (kinds.ev && (kinds.gas || kinds.hybrid) && !/electric|ev\b/.test(md)) put(mk, `${md} electric`, year, kinds.ev, true);
  }
  return out;
}

// Keep the old table's years; add EPA years it lacks, under the old model names too (an EPA base model
// whose words start the old name: "silverado" fills "silverado 1500"), so lookups for newer cars land
// on the same name they did before.
export function merge(old, epa) {
  const out = JSON.parse(JSON.stringify(old));
  let added = 0;
  for (const [mk, models] of Object.entries(epa)) {
    const byLen = Object.keys(models).map((md) => [md.split(" "), md]).sort((a, b) => b[0].length - a[0].length);
    const joined = new Map(Object.keys(models).map((md) => [md.replace(/ /g, ""), md]));
    for (const [md, years] of Object.entries(models)) for (const [y, v] of Object.entries(years)) if (!out[mk]?.[md]?.[y]) (((out[mk] ||= {})[md] ||= {})[y] = v), added++;
    for (const oldMd of Object.keys(old[mk] || {})) {
      const t = oldMd.split(" ");
      // the same name with spaces dropped first ("rav 4" is the old "rav4"), else the longest EPA name
      // whose words start the old name
      const same = joined.get(oldMd.replace(/ /g, ""));
      const hit = same ? [null, same] : byLen.find(([et]) => et.every((w, i) => t[i] === w));
      if (!hit || hit[1] === oldMd) continue;
      for (const [y, v] of Object.entries(models[hit[1]])) if (!out[mk][oldMd][y] && Number(y) > 2017) (out[mk][oldMd][y] = v), added++;
    }
  }
  return { table: out, added };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [csvPath, outPath] = process.argv.slice(2);
  const epa = buildEpa(parseCsv(fs.readFileSync(csvPath, "utf8")));
  const old = JSON.parse(fs.readFileSync(outPath, "utf8"));
  const { table, added } = merge(old, epa);
  const n = Object.values(epa).reduce((s, m) => s + Object.keys(m).length, 0);
  if (n < 500) throw new Error(`only ${n} EPA models parsed; refusing to write`);
  fs.writeFileSync(outPath, JSON.stringify(table));
  console.log(`EPA models ${n}, entries added ${added}, KB ${Math.round(fs.statSync(outPath).size / 1e3)}`);
}
