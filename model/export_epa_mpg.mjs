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
  let md = norm(baseModel).split(" ").filter((w) => !DROP.has(w)).join(" ");
  md = md.replace(/^([a-z]+)(\d)/, "$1 $2"); // f150 -> f 150, like msrp.js's last rewrite
  if (mk === "ram" || (mk === "dodge" && /^ram\b/.test(md))) {
    const n = md.match(/\b([1-5]500)\b/);
    if (n) return ["dodge", `ram pickup ${n[1]}`];
    mk = "dodge";
  }
  return [mk, md];
}

export function buildEpa(rows) {
  const head = rows[0];
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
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
    const k = `${mk}|${md}|${year}`;
    if (!groups.has(k)) groups.set(k, {});
    (groups.get(k)[kind] ||= []).push([city, hwy]);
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
    for (const [md, years] of Object.entries(models)) for (const [y, v] of Object.entries(years)) if (!out[mk]?.[md]?.[y]) (((out[mk] ||= {})[md] ||= {})[y] = v), added++;
    for (const oldMd of Object.keys(old[mk] || {})) {
      const t = oldMd.split(" ");
      const hit = byLen.find(([et]) => et.every((w, i) => t[i] === w));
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
