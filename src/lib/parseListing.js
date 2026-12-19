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
const num = (s, k) => {
  const v = Number(String(s).replace(/,/g, ""));
  return Math.round(k ? v * 1000 : v);
};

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

// makes: menu make keys; families(make) -> [{ label, trims: [...] }] from the Year/Make/Model menus
export function parseListing(text, makes, families) {
  const out = {};
  const w = words(text);
  const year = text.match(/\b(19[5-9]\d|20[0-3]\d)\b/);
  if (year) out.year = year[1];
  // make: the longest make (or nickname) mentioned
  let make = null, best = 0;
  for (const [nick, mk] of Object.entries(MAKE_WORDS)) if (w.includes(` ${nick} `) && nick.length > best) (make = mk), (best = nick.length);
  for (const mk of makes) {
    const name = mk.replace(/-/g, " ");
    if (w.includes(` ${name} `) && name.length > best) (make = mk), (best = name.length);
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
      const trim = (fam.trims || []).filter((t) => after.includes(` ${t.toLowerCase()} `)).sort((a, b) => b.length - a.length)[0];
      if (trim) out.trim = trim;
    }
  }
  const odo = mileage(text);
  if (odo) out.odometer = String(odo);
  const price = money(text);
  if (price) out.asking = String(price);
  const t = text.toLowerCase();
  if (/salvage/.test(t)) out.title_status = "salvage";
  else if (/rebuil[td]|reconstructed/.test(t)) out.title_status = "rebuilt";
  else if (/clean title/.test(t)) out.title_status = "clean";
  if (/salvage|rebuil[td]|frame damage/.test(t)) out.accident_history = "major";
  const cond = ["like new", "excellent", "good", "fair"].find((c) => t.includes(`${c} condition`) || t.includes(`condition: ${c}`) || t.includes(`condition ${c}`));
  if (cond) out.condition = cond;
  const st = stateOf(text);
  if (st) out.state = st;
  return out;
}
