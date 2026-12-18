// VINs: find one in text, check it, and decode it with NHTSA's free vPIC service
// (https://vpic.nhtsa.dot.gov/api/), which the browser can call directly.

const VALUES = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

// North American VINs carry a check digit in position 9; others may not, so it's only a hint.
export function checkDigitOk(vin) {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const c = vin[i];
    sum += (/\d/.test(c) ? Number(c) : VALUES[c]) * WEIGHTS[i];
  }
  const want = sum % 11 === 10 ? "X" : String(sum % 11);
  return vin[8] === want;
}

// 17 characters, no I, O or Q. Must mix letters and digits, so a long number isn't taken for one.
export function findVin(text) {
  for (const m of String(text).toUpperCase().matchAll(/\b[A-HJ-NPR-Z0-9]{17}\b/g)) {
    const v = m[0];
    if (/[A-Z]/.test(v) && /\d/.test(v)) return v;
  }
  return null;
}

const pick = (v) => (v && v !== "Not Applicable" ? String(v).trim() : "");

// vPIC's answer -> our form's words
export function vinFields(r) {
  const out = {};
  const body = pick(r.BodyClass).toLowerCase();
  const type =
    /pickup/.test(body) ? "pickup"
    : /sport utility|crossover|multi-purpose/.test(body) ? "SUV"
    : /minivan/.test(body) ? "mini-van"
    : /van/.test(body) ? "van"
    : /convertible|cabriolet|roadster/.test(body) ? "convertible"
    : /coupe/.test(body) ? "coupe"
    : /hatchback|liftback/.test(body) ? "hatchback"
    : /wagon/.test(body) ? "wagon"
    : /sedan|saloon/.test(body) ? "sedan"
    : "";
  if (type) out.type = type;
  const drive = pick(r.DriveType).toLowerCase();
  if (/4wd|4x4|awd|all.?wheel|four.?wheel/.test(drive)) out.drive = "4wd";
  else if (/fwd|front/.test(drive)) out.drive = "fwd";
  else if (/rwd|rear/.test(drive)) out.drive = "rwd";
  const fuel = `${pick(r.FuelTypePrimary)} ${pick(r.ElectrificationLevel)}`.toLowerCase();
  if (/hybrid/.test(fuel)) out.fuel = "hybrid";
  else if (/electric/.test(fuel) && !/gasoline/.test(fuel)) out.fuel = "electric";
  else if (/diesel/.test(fuel)) out.fuel = "diesel";
  else if (/gasoline|flexible|ethanol/.test(fuel)) out.fuel = "gas";
  const cyl = Number(pick(r.EngineCylinders));
  if (cyl >= 2 && cyl <= 16 && out.fuel !== "electric") out.cylinders = String(cyl);
  const tr = pick(r.TransmissionStyle).toLowerCase();
  if (/manual/.test(tr)) out.transmission = "manual";
  else if (/automatic|cvt|dual.?clutch/.test(tr)) out.transmission = "automatic";
  return out;
}

// -> { year, make, model, trim, text, fields } or throws
export async function decodeVin(vin, fetchImpl = fetch) {
  let res;
  try {
    res = await fetchImpl(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
  } catch {
    throw new Error("Couldn't reach NHTSA's VIN decoder (offline or blocked)");
  }
  if (!res.ok) throw new Error("NHTSA's VIN decoder didn't answer");
  const r = (await res.json()).Results?.[0] || {};
  const year = pick(r.ModelYear), model = pick(r.Model);
  // "HONDA" -> "Honda", "LAND ROVER" -> "Land Rover"; short names stay as they are ("BMW", "GMC")
  const make = pick(r.Make).replace(/[A-Z]+/gi, (w) => (w.length <= 3 ? w : w[0] + w.slice(1).toLowerCase()));
  if (!year || !make) throw new Error("NHTSA couldn't decode that VIN");
  const trim = pick(r.Trim) || pick(r.Series);
  return { year, make, model, trim, text: [year, make, model, trim].filter(Boolean).join(" "), fields: vinFields(r) };
}
