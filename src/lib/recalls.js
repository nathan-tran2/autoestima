// Safety recalls for a model year, from NHTSA's free public recall API (called from the browser).
// Model-wide campaigns: a given car may already have been repaired, which only its VIN can show.
import { makeName } from "./names";

const firstSentence = (s) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  const m = t.match(/^(.{40,260}?[.!?])\s/);
  return m ? m[1] : t.slice(0, 220);
};

export async function fetchRecalls(make, model, year, fetchImpl = fetch) {
  if (!make || !model || !year) return null;
  const mk = makeName(make).toUpperCase();
  const md = String(model).toUpperCase();
  const r = await fetchImpl(`https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(mk)}&model=${encodeURIComponent(md)}&modelYear=${encodeURIComponent(year)}`);
  if (!r.ok) return null;
  const j = await r.json();
  const items = (j.results || [])
    .map((x) => ({
      id: x.NHTSACampaignNumber,
      date: x.ReportReceivedDate,
      component: String(x.Component || "").split(":")[0].toLowerCase(),
      summary: firstSentence(x.Summary),
      serious: !!(x.parkIt || x.parkOutSide),
    }))
    .sort((a, b) => b.serious - a.serious);
  return { count: items.length, items };
}
