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

function familyPhoto(car) {
  if (!photos || !car) return null;
  const fam = car.family || photos.models[`${car.manufacturer}|${car.model}`];
  if (fam && photos.families[fam]) return photos.families[fam];
  // a picked model name like "camry le": try shorter prefixes
  const words = String(car.model || "").toLowerCase().split(" ");
  for (let n = words.length - 1; n >= 1; n--) {
    const f = photos.models[`${car.manufacturer}|${words.slice(0, n).join(" ")}`];
    if (f && photos.families[f]) return photos.families[f];
  }
  return null;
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
  return car.photo_url || car.photo || familyPhoto(car);
}

// Whether the photo shown matches the listing's model year, for the caption.
export const photoMatch = (car) => !!(car && !car.photo_url && car.photo_exact);
export const familyKey = (c) => `${c.manufacturer}|${c.model}`;
