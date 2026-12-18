// Photos of a similar car. The original Craigslist photo links are dead, so each listing ships with a
// Wikimedia Commons photo of the same model (and the same model year when one exists, picked ahead of
// time by the old backend's photo search). Cars without one get the model family's photo.
import { useEffect, useState } from "react";
import { load } from "./api";

let photos = null;
const listeners = new Set();
load("photos").then((p) => {
  photos = p;
  listeners.forEach((f) => f());
});

// Wikimedia thumbnails come in fixed widths; ask for a bigger one for full-screen use.
export const sized = (url, w) => (url && /\/\d+px-/.test(url) ? url.replace(/\/\d+px-/, `/${w}px-`) : url);

// photos.json "years" keeps Commons paths short (model/year_photos.py): "a/ab/X.jpg" is the 960px thumbnail of X.jpg
const THUMB = "https://thumb.wikimedia.org/wikipedia/commons/thumb/";
const UP = "https://upload.wikimedia.org/wikipedia/commons/";
const unpack = (s) =>
  s.startsWith("u:") ? UP + s.slice(2) : s.startsWith("t:") ? THUMB + s.slice(2) : s.startsWith("x:") ? s.slice(2) : `${THUMB}${s}/960px-${s.split("/").pop()}`;

function familyOf(car) {
  const has = (f) => f && (photos.families[f] || photos.years?.[f]);
  const fam = car.family || photos.models[`${car.manufacturer}|${String(car.model || "").toLowerCase()}`];
  if (has(fam)) return fam;
  // a picked model name like "camry le": try shorter prefixes
  const words = String(car.model || "").toLowerCase().split(" ");
  for (let n = words.length - 1; n >= 1; n--) {
    const f = photos.models[`${car.manufacturer}|${words.slice(0, n).join(" ")}`];
    if (has(f)) return f;
  }
  return null;
}

// The family's photo from the nearest model year we have (within 3), else its one family photo.
// gap: model years between the photo and the car (0 = same year), or null when it's the family photo.
function familyPhoto(car) {
  if (!photos || !car) return null;
  const fam = familyOf(car);
  if (!fam) return null;
  const byYear = photos.years?.[fam];
  const y = Number(car.year);
  if (byYear && y) {
    let best = null;
    for (const k in byYear) if (best == null || Math.abs(k - y) < Math.abs(best - y)) best = k;
    if (best != null && Math.abs(best - y) <= 3) return { url: unpack(byYear[best]), gap: Math.abs(best - y), year: Number(best) };
  }
  // a family photo from a far-off generation (a 1969 Charger for a 2015) is worse than the drawn car
  const fy = photos.family_year?.[fam];
  if (y && fy && Math.abs(fy - y) > 5) return null;
  if (!photos.families[fam]) return null;
  return { url: photos.families[fam], gap: null, year: fy || null };
}

export function usePhoto(car) {
  const [, force] = useState(0);
  useEffect(() => {
    if (photos) return;
    const f = () => force((n) => n + 1);
    listeners.add(f);
    return () => listeners.delete(f);
  }, []);
  if (!car) return null;
  return car.photo_url || car.photo || familyPhoto(car)?.url || null;
}

// For cards that only know the model and year (Value, Saved): the photo and whether it's the same model year.
export function useModelPhoto(car) {
  const [, force] = useState(0);
  useEffect(() => {
    if (photos) return;
    const f = () => force((n) => n + 1);
    listeners.add(f);
    return () => listeners.delete(f);
  }, []);
  return car ? familyPhoto(car) : null;
}

// Whether the photo shown matches the listing's model year, for the caption.
export const photoMatch = (car) => !!(car && !car.photo_url && car.photo_exact);
export const familyKey = (c) => `${c.manufacturer}|${c.model}`;
