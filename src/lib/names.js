// Display helpers: money, miles, and the usual spelling of makes and models.
export const money = (n) =>
  n == null || Number.isNaN(Number(n)) ? "—" : Number(n).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const shortMoney = (n) => (n == null ? "—" : n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n)}`);
export const miles = (n) => (n == null ? "—" : `${Math.round(n).toLocaleString()} mi`);

// Craigslist names are lowercase; restore the usual spelling of models and trims.
const WORDS = {
  "cr-v": "CR-V", "hr-v": "HR-V", "rav4": "RAV4", "4runner": "4Runner", "cx-5": "CX-5", "cx-9": "CX-9", "cx-3": "CX-3",
  "mx-5": "MX-5", "e-class": "E-Class", "c-class": "C-Class", "s-class": "S-Class", "gl-class": "GL-Class", "m-class": "M-Class",
  "f-150": "F-150", "f-250": "F-250", "f-350": "F-350", "f150": "F-150", "f250": "F-250", "rx": "RX", "es": "ES", "is": "IS",
  "gs": "GS", "gx": "GX", "nx": "NX", "lx": "LX", "ex": "EX", "ex-l": "EX-L", "exl": "EXL", "lt": "LT", "ls": "LS", "ltz": "LTZ",
  "le": "LE", "xle": "XLE", "se": "SE", "sel": "SEL", "slt": "SLT", "sle": "SLE", "xlt": "XLT", "sr5": "SR5", "sr": "SR",
  "gt": "GT", "si": "Si", "sv": "SV", "sl": "SL", "ld": "LD", "xl": "XL", "rs": "RS", "ss": "SS", "awd": "AWD", "4wd": "4WD",
  "2wd": "2WD", "4x4": "4x4", "fwd": "FWD", "rwd": "RWD", "4d": "4D", "2d": "2D", "hd": "HD", "2500hd": "2500HD",
  "3500hd": "3500HD", "suv": "SUV", "trd": "TRD", "gti": "GTI", "tdi": "TDI", "wrx": "WRX", "sti": "STI", "srt": "SRT",
  "srt8": "SRT8", "rt": "RT", "r/t": "R/T", "z71": "Z71", "amg": "AMG", "xdrive": "xDrive", "mini-van": "Minivan", "cx": "CX",
  // model names people know in a particular spelling
  "cr-v": "CR-V", "hr-v": "HR-V", "c-hr": "C-HR", "cx-3": "CX-3", "cx-5": "CX-5", "cx-9": "CX-9", "cx-30": "CX-30", "mx-5": "MX-5",
  "f-150": "F-150", "f-250": "F-250", "f-350": "F-350", "rav4": "RAV4", "4runner": "4Runner", "ecosport": "EcoSport", "rx": "RX",
  "nx": "NX", "gx": "GX", "es": "ES", "glc": "GLC", "gle": "GLE", "gla": "GLA", "cla": "CLA", "gls": "GLS", "mdx": "MDX", "rdx": "RDX",
  "tlx": "TLX", "ilx": "ILX", "mkz": "MKZ", "mkc": "MKC", "xt5": "XT5", "xt4": "XT4", "cts": "CTS", "ats": "ATS",
  "srx": "SRX", "xts": "XTS", "ct6": "CT6", "mkx": "MKX", "mks": "MKS", "mkt": "MKT", "lacrosse": "LaCrosse", "cc": "CC", "qx60": "QX60", "qx80": "QX80",
  "qx50": "QX50", "rc": "RC", "lc": "LC", "ux": "UX", "gs 350": "GS 350",
};
export const title = (s) =>
  String(s ?? "")
    .split(" ")
    .map((w) => WORDS[w.toLowerCase()] || (/^\d/.test(w) || /^[a-z]{1,2}\d{1,3}[a-z]?$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");

const MAKE_NAMES = {
  bmw: "BMW", gmc: "GMC", rover: "Land Rover", "mercedes-benz": "Mercedes-Benz", mini: "MINI", ram: "Ram", "alfa-romeo": "Alfa Romeo",
  "aston-martin": "Aston Martin", "land rover": "Land Rover", "harley-davidson": "Harley-Davidson",
  "rolls-royce": "Rolls-Royce", mclaren: "McLaren", hummer: "HUMMER", fiat: "FIAT",
};
export const makeName = (m) => MAKE_NAMES[m] || title(String(m || "").replace("-", " "));
export const modelName = (m) => title(m);
export const carName = (c) => `${c.year ?? ""} ${makeName(c.manufacturer)} ${modelName(c.model)}`.trim();

// Plain deal labels. Each listing stores a finer grade (deal_tier S-F) used for filtering.
// Grades come from where the price sits among real prices of similar cars (engine/features.js).
const GROUP = { S: "great", A: "great", B: "good", C: "fair", D: "high", F: "over" };
export const dealOf = (tier) => GROUP[tier] || null;
export const DEAL_LABEL = { great: "Great deal", good: "Good deal", fair: "Typical price", high: "High price", over: "Overpriced" };

// "thirteen tests": a count in words up to twenty, digits after
const WORDS_N = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
export const numberWord = (n) => WORDS_N[n] ?? String(n);
