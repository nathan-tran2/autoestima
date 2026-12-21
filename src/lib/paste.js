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
