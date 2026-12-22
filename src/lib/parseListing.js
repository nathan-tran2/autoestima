// Pull year, make, model, mileage, price, condition and title out of a pasted listing
// ("2016 Honda Civic EX, 85k miles, clean title, $11,500 obo"). Plain pattern matching, in the browser.
const MAKE_WORDS = {
  chevy: "chevrolet", vw: "volkswagen", volkswagon: "volkswagen", mercedes: "mercedes-benz", benz: "mercedes-benz", "mercedes benz": "mercedes-benz",
  "land rover": "rover", "range rover": "rover", landrover: "rover", "alfa romeo": "alfa-romeo", "aston martin": "aston-martin",
  "rolls royce": "rolls-royce", infinity: "infiniti", hyundia: "hyundai", toyta: "toyota", lambo: "lamborghini",
};
const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9.$]+/g, " ")} `;

function money(text) {
  // "$11,500", "11500 obo", "price: 11.5k", "asking 9,800"
  const cands = [];
  for (const m of text.matchAll(/\$\s*([\d,]+(?:\.\d+)?)\s*(k)?/gi)) cands.push(num(m[1], m[2]));
  for (const m of text.matchAll(/(?:price|asking|obo|firm|cash)\s*[:\-]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?/gi)) cands.push(num(m[1], m[2]));
  for (const m of text.matchAll(/([\d,]{4,7})\s*(?:obo|firm|or best offer|cash)/gi)) cands.push(num(m[1]));
  return cands.find((v) => v >= 500 && v <= 3_000_000) ?? null;
}
// a short typed description with one number left after the year and the miles ("2019 camry le 45k miles 18500"):
// that number is the price. Not in longer text (phone numbers, stock numbers), and never a ZIP code after a state.
function barePrice(text, year, odo) {
  // with no miles found, a lone number is as likely the miles ("2016 civic 85000"), so leave it
  if (!odo || text.trim().split(/\s+/).length > 15) return null;
  const cands = [];
  for (const m of text.matchAll(/(?<![\w$.,-])(\d{1,3}(?:,\d{3})+|\d{4,6})(?![\w.,]*\s*(?:k\b|miles|mi\b|mls))(?![\w,.]*\d)/gi)) {
    const v = Number(m[1].replace(/,/g, ""));
    if (year && m[1] === year[1]) continue;
    if (odo && v === odo) continue;
    if (/^[1-5]500$/.test(m[1]) && /[a-z]\s*$/i.test(text.slice(0, m.index))) continue; // "Sierra 1500", "Ram 2500": the truck's class
    if (/(?:\b[A-Z]{2}|\b(?:alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|ohio|oklahoma|oregon|pennsylvania|tennessee|texas|utah|vermont|virginia|washington|wisconsin|wyoming|carolina|dakota|hampshire|jersey|mexico|york|island))\s*$/i.test(text.slice(0, m.index))) continue;
    if (v >= 1000 && v <= 300_000) cands.push(v);
  }
  return cands.length === 1 ? cands[0] : null;
}
const num = (s, k) => {
  const v = Number(String(s).replace(/,/g, ""));
  return Math.round(k ? v * 1000 : v);
};

// an odometer in kilometers ("120,000 km", Canadian ads), as { km, miles }
function kilometers(text) {
  const m = text.toLowerCase().match(/(?<![$\d,.])(\d[\d,.]*)\s*(k)?\s*(?:km|kms|kilometers|kilometres)\b/);
  const km = m && miles(m[1], m[2]);
  return km ? { km, miles: Math.round(km * 0.621371) } : null;
}

function mileage(text) {
  const t = text.toLowerCase();
  // a labeled number first ("Mileage: 52,000", "Miles: 52k"), then "52,000 miles", then a bare "52k";
  // never a dollar amount ("$15k", "Price: $16,000. Miles: ...")
  let m = t.match(/(?:odometer|mileage)\s*[:\-]?\s*([\d,.]+)\s*(k\b)?/);
  if (m) return miles(m[1], m[2]);
  m = t.match(/miles\s*[:\-]\s*([\d,.]+)\s*(k\b)?/);
  if (m) return miles(m[1], m[2]);
  m = t.match(/(?<![$\d,.])(\d[\d,.]*)\s*(k)?\s*(?:miles|mi\b|mls)/);
  if (m) return miles(m[1], m[2]);
  m = t.match(/(?<![$\d.,])\b(\d{2,3})\s*k\b(?!\s*obo)/);
  if (m) return miles(m[1], "k");
  return null;
}
const miles = (s, k) => {
  let v = Number(String(s).replace(/,/g, ""));
  if (k || (v > 0 && v < 1000 && /\./.test(s))) v *= 1000;
  return v > 0 && v < 1_000_000 ? Math.round(v) : null;
};

const STATES = {
  alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co", connecticut: "ct", delaware: "de", "district of columbia": "dc",
  florida: "fl", georgia: "ga", hawaii: "hi", idaho: "id", illinois: "il", indiana: "in", iowa: "ia", kansas: "ks", kentucky: "ky", louisiana: "la", maine: "me",
  maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn", mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv",
  "new hampshire": "nh", "new jersey": "nj", "new mexico": "nm", "new york": "ny", "north carolina": "nc", "north dakota": "nd", ohio: "oh", oklahoma: "ok",
  oregon: "or", pennsylvania: "pa", "rhode island": "ri", "south carolina": "sc", "south dakota": "sd", tennessee: "tn", texas: "tx", utah: "ut", vermont: "vt",
  virginia: "va", washington: "wa", "west virginia": "wv", wisconsin: "wi", wyoming: "wy",
};
const CODES = new Set(Object.values(STATES));

// codes that are also everyday words in capitals ("runs great OK."), so "City XX" without a comma skips them
const WORDLIKE = new Set(["ok", "in", "me", "or", "hi", "oh"]);

// "Raleigh, NC" / "in North Carolina" / "Raleigh NC 27601": full names anywhere; two-letter codes only in
// capitals, after a comma or "in", or after a place name at the end of a line (optionally with a ZIP)
function stateOf(text) {
  const w = words(text);
  let best = null;
  for (const [name, code] of Object.entries(STATES)) if (w.includes(` ${name} `) && (!best || name.length > best[0].length)) best = [name, code];
  if (best) return best[1];
  const m = text.match(/(?:,\s*|\bin\s+)([A-Z]{2})\b/);
  if (m && CODES.has(m[1].toLowerCase())) return m[1].toLowerCase();
  const e = text.match(/\b[A-Z][a-z]+\s+([A-Z]{2})(?:\s+\d{5})?(?=\s*(?:$|[,.;)\n]))/m);
  const code = e && e[1].toLowerCase();
  return code && CODES.has(code) && !WORDLIKE.has(code) ? code : null;
}

// a two-digit model year ("selling my 08 accord", "'15 F-150"), only when a make or a model only one make has
// comes right after it, so "22 inch rims" or "25 mpg" aren't read as years. Shaped like a regex match.
function shortYear(text, makes, families) {
  const nowYY = new Date().getFullYear() % 100;
  for (const m of text.matchAll(/(?<![\w$.,'’-])['’]?(\d{2})(?=\s+[A-Za-z])/g)) {
    const yy = Number(m[1]);
    const full = yy <= nowYY + 1 ? 2000 + yy : yy >= 80 ? 1900 + yy : null;
    if (!full) continue;
    const next = text.slice(m.index + m[0].length).trim().split(/[\s,;]+/).slice(0, 3).map(squash);
    const isMake = next.slice(0, 2).some((t) => MAKE_WORDS[t] || makes.some((mk) => squash(mk) === t));
    let isModel = false;
    for (let k = Math.min(3, next.length); k >= 1 && !isModel; k--) {
      const key = next.slice(0, k).join("");
      if (key.length >= 3 && !/^\d+$/.test(key)) isModel = makes.filter((mk) => (families(mk) || []).some((f) => squash(f.label) === key)).length === 1;
    }
    if (isMake || isModel) return Object.assign([m[0], String(full)], { index: m.index });
  }
  return null;
}

// makes: menu make keys; families(make) -> [{ label, trims: [...] }] from the Year/Make/Model menus
export function parseListing(text, makes, families) {
  const out = {};
  const w = words(text);
  const year = text.match(/\b(19[5-9]\d|20[0-3]\d)\b/) || shortYear(text, makes, families);
  if (year) out.year = year[1];
  // make: the longest make (or nickname) mentioned
  let make = null, best = 0;
  for (const [nick, mk] of Object.entries(MAKE_WORDS)) if (w.includes(` ${nick} `) && nick.length > best) (make = mk), (best = nick.length);
  for (const mk of makes) {
    const name = mk.replace(/-/g, " ");
    if (w.includes(` ${name} `) && name.length > best) (make = mk), (best = name.length);
  }
  // no make, but a typed "2019 camry le" or "2020 f-150": the model right after the year, if only one make has it
  if (!make && year) {
    const next = text.slice(year.index + year[0].length).trim().split(/[\s,;]+/).slice(0, 3).map(squash);
    for (let k = Math.min(3, next.length); k >= 1 && !make; k--) {
      const key = next.slice(0, k).join("");
      if (key.length < 2 || /^\d+$/.test(key)) continue;
      const hits = makes.filter((mk) => (families(mk) || []).some((f) => squash(f.label) === key));
      if (hits.length === 1) make = hits[0];
    }
  }
  if (make) out.manufacturer = make;
  // model: the longest menu family whose name appears (spaces and dashes ignored: "crv" = "CR-V")
  const flat = squash(text);
  if (make) {
    let fam = null;
    for (const f of families(make) || []) {
      const s = squash(f.label);
      if (s.length >= 2 && (w.includes(` ${f.label.toLowerCase()} `) || (s.length >= 3 && flat.includes(s))) && (!fam || s.length > squash(fam.label).length)) fam = f;
    }
    if (fam) {
      out.model = fam.label;
      const after = w.slice(w.indexOf(fam.label.toLowerCase()) + fam.label.length);
      // trims normalized like the text, so "EX-L" matches "ex-l" (both read as "ex l"), and the longest wins
      const trim = (fam.trims || []).filter((t) => after.includes(words(t))).sort((a, b) => b.length - a.length)[0];
      if (trim) out.trim = trim;
    }
  }
  // kilometers only when the text gives no miles: converted, and the km kept so the page can say so
  const km = kilometers(text);
  const odo = (km && !/\b(?:miles|mi|mls)\b/i.test(text) ? km.miles : null) ?? mileage(text);
  if (odo) out.odometer = String(odo);
  if (km && odo === km.miles) out.odometer_km = String(km.km);
  const price = money(text) ?? barePrice(text, year, odo);
  if (price) out.asking = String(price);
  const t = text.toLowerCase();
  // a labeled title first (Craigslist's "title status: clean"), then words anywhere
  const lt = t.match(/title(?:\s*status)?\s*[:\-]\s*(clean|rebuilt|salvage|lien|missing|parts only)\b/);
  if (lt) out.title_status = lt[1];
  else if (/salvage/.test(t)) out.title_status = "salvage";
  else if (/rebuil[td]|reconstructed/.test(t)) out.title_status = "rebuilt";
  else if (/clean title/.test(t)) out.title_status = "clean";
  if (/rebuil[td]|frame damage/.test(t) || ["salvage", "rebuilt"].includes(out.title_status) || (!lt && /salvage/.test(t))) out.accident_history = "major";
  const cond = ["like new", "excellent", "good", "fair"].find((c) => t.includes(`${c} condition`) || t.includes(`condition: ${c}`) || t.includes(`condition ${c}`));
  if (cond) out.condition = cond;
  // a model named for a state ("Colorado") doesn't put the car there
  const st = stateOf(out.model ? text.replace(new RegExp(`\\b${out.model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " ") : text);
  if (st) out.state = st;
  return out;
}
