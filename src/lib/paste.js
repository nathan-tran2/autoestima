// How far the paste step moves our estimate toward the pasted ads: n / (n + n0) of the way with n ads, so
// more ads pull further (market.paste.n0, model/model_calibrate.mjs). A collector car, or a stored band
// with no n0 (before Dec 21), goes all the way.
export function pastePull(n, n0, collector = false) {
  if (collector || !(n0 > 0) || !(n > 0)) return 1;
  return n / (n + n0);
}

// the value after pasting: the estimate times the ads' median ratio, raised to the pull
export function pastedValue(estimate, ratio, pull) {
  return estimate * ratio ** pull;
}

// the likely range around the pasted value, as [low, high] prices: k times this car's own likely-range
// half-width (in log price) either side when market.paste has k, else the stored fixed range
export function pastedRange(value, band, rangeHalf) {
  if (!(value > 0) || !band) return null;
  const [lo, hi] = band.k > 0 && rangeHalf > 0 ? [-band.k * rangeHalf, band.k * rangeHalf] : [band.q10, band.q90];
  if (lo == null || hi == null) return null;
  return [value * Math.exp(lo), value * Math.exp(hi)];
}
