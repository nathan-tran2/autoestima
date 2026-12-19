// Turns text pasted from a page of search results into one short line per ad ("2019 Honda Civic Sport,
// 82,094 miles, $18,129"), so each can be parsed on its own. Copying a results page gives one line per
// field, in a site's own order: Cars.com puts the price and miles above the title, Autotrader below it,
// and both mix in price drops ("$1.5K", "Price Drop -$1,964"), monthly payments and dealer distances
// ("20 mi. away"), which must not be read as the price or the mileage. Ads typed one per line or one per
// paragraph pass through as they are.
const TITLE = /^(?:used|certified(?:\s+pre-owned)?|cpo|new)?\s*((?:19|20)\d{2})\s+[a-z][\w-]*\s+\S/i;
const FULL_PRICE = /^\$?\s?(\d{1,3}(?:,\d{3})+|\d{4,6})(?:\.\d\d)?$/; // a standalone price: "$18,129", "15,980"
const MILES = /^(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?\s*mi(?:les)?\b\.?(?!.*\baway\b)/i; // "82,094 mi.", "90K mi"
const SHORT = /^[\w/+&.-]+(?:\s+[\w/+&.-]+){0,3}$/; // a trim on its own line: "Sport", "EX-L", "SRT Hellcat"
const NOT_TRIM = /\b(deal|price|demand|value|mi|miles|est|used|certified|new|available|availability|fees|included|away|great|good|fair|high)\b|\$/i;

const fallback = (text) => {
  const blocks = text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  return blocks.length > 1 ? blocks : text.split(/\n/).map((s) => s.trim()).filter(Boolean);
};

export function splitAds(text, max = 12) {
  const lines = String(text || "").split(/\n/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const titles = lines.map((l, i) => (TITLE.test(l) && !MILES.test(l) ? i : -1)).filter((i) => i >= 0);
  // ads already written one per line ("2019 Camry SE, 52k miles, $18,900") carry their own price
  const selfContained = titles.filter((i) => /\$\s?\d|\d\s*k?\s*(mi|miles)\b/i.test(lines[i].replace(TITLE, ""))).length;
  if (titles.length < 2 || selfContained >= titles.length / 2) return fallback(text).slice(0, max);

  // which side of the title the price sits on: look at where the first price falls in each gap
  let before = 0, after = 0;
  for (let k = 0; k + 1 < titles.length; k++) {
    const a = titles[k] + 1, b = titles[k + 1];
    const p = lines.slice(a, b).findIndex((l) => FULL_PRICE.test(l));
    if (p < 0) continue;
    if ((p + 0.5) / (b - a) > 0.5) before++;
    else after++;
  }
  // the ends say it too, which settles short pastes of two or three ads: a price just above the first
  // title, or just below the last one
  const priceIn = (a, b) => lines.slice(Math.max(a, 0), Math.max(b, 0)).some((l) => FULL_PRICE.test(l));
  const last = titles[titles.length - 1];
  if (priceIn(titles[0] - 6, titles[0])) before += 1.5;
  if (priceIn(last + 1, Math.min(last + 9, lines.length))) after += 1.5;
  const priceFirst = before > after;

  const out = [];
  titles.forEach((t, k) => {
    const lo = k ? titles[k - 1] + 1 : 0, hi = k + 1 < titles.length ? titles[k + 1] : lines.length;
    let miles = null, price = null;
    if (priceFirst) {
      // ... price, price drop, miles, monthly payment, TITLE
      for (let i = t - 1; i >= lo && miles == null; i--) if (MILES.test(lines[i])) miles = i;
      const from = miles ?? t;
      for (let i = from - 1; i >= lo && price == null; i--) if (FULL_PRICE.test(lines[i])) price = i;
    } else {
      // TITLE, trim, miles, badges, price drop, price, monthly payment ...
      for (let i = t + 1; i < hi && miles == null; i++) if (MILES.test(lines[i])) miles = i;
      for (let i = (miles ?? t) + 1; i < hi && price == null; i++) if (FULL_PRICE.test(lines[i])) price = i;
    }
    const trim = !priceFirst && lines[t + 1] && SHORT.test(lines[t + 1]) && !NOT_TRIM.test(lines[t + 1]) ? ` ${lines[t + 1]}` : "";
    const title = lines[t].replace(/^(?:used|certified(?:\s+pre-owned)?|cpo|new)\s+/i, "") + trim;
    if (miles == null || price == null) return out.push(title); // let the parser say what's missing
    const m = lines[miles].match(MILES);
    const mi = Math.round(Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1));
    const usd = Number(lines[price].match(FULL_PRICE)[1].replace(/,/g, ""));
    out.push(`${title}, ${mi.toLocaleString("en-US")} miles, $${usd.toLocaleString("en-US")}`);
  });
  return out.slice(0, max);
}
