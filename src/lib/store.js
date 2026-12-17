// One place for a visitor's own data: questionnaire answers, history, saved cars and valuations.
// The site has no accounts or server, so everything stays in this browser's localStorage.
// Functions keep a `user` argument (always null) so the pages read the same as before.

const local = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage full or blocked: data just won't persist */
    }
  },
};

const slim = (c) => {
  const keep = ["id", "manufacturer", "model", "year", "odometer", "type", "body", "fuel", "drive", "price", "estimate", "deal_tier", "deal_ratio", "photo", "photo_exact", "photo_url", "family", "state", "condition", "title_status", "paint_color"];
  return Object.fromEntries(keep.map((k) => [k, c[k] ?? null]));
};

// ---- questionnaire answers --------------------------------------------------------------
export const getPrefs = async () => local.get("cv-prefs", null);
export const savePrefs = async (_user, prefs) => local.set("cv-prefs", prefs);

// ---- browsing history ---------------------------------------------------------------------
export async function logView(_user, car) {
  const views = local.get("cv-views", []);
  views.unshift({ id: car.id, at: new Date().toISOString(), car: slim(car) });
  local.set("cv-views", views.slice(0, 200));
}
export const listViews = async () => local.get("cv-views", []).map((v) => ({ at: v.at, car: v.car }));

// ---- saved cars -----------------------------------------------------------------------------
export const isSaved = async (_user, id) => local.get("cv-saved", []).some((s) => s.id === id);
export async function toggleSave(_user, car, saved) {
  const list = local.get("cv-saved", []).filter((s) => s.id !== car.id);
  if (!saved) list.unshift({ id: car.id, at: new Date().toISOString(), car: slim(car) });
  local.set("cv-saved", list);
}
export const listSaved = async () => local.get("cv-saved", []);

// ---- valuations -----------------------------------------------------------------------------
export async function saveValuation(_user, v) {
  const list = local.get("cv-valuations", []);
  list.unshift({ ...v, id: Date.now(), created_at: new Date().toISOString() });
  local.set("cv-valuations", list.slice(0, 50));
}
export const listValuations = async () => local.get("cv-valuations", []);
export function deleteValuation(id) {
  local.set("cv-valuations", local.get("cv-valuations", []).filter((v) => v.id !== id));
}

// ---- what the recommender needs ---------------------------------------------------------------
export function guestSignals() {
  const events = [
    ...local.get("cv-views", []).map((v) => ({ kind: "view", at: v.at, car: v.car })),
    ...local.get("cv-saved", []).map((v) => ({ kind: "save", at: v.at, car: v.car })),
    ...local.get("cv-valuations", []).map((v) => ({ kind: "valuation", at: v.created_at, car: { ...v.inputs, estimate: v.estimate } })),
  ];
  const seen = [...new Set(local.get("cv-saved", []).map((s) => s.id))];
  return { events, prefs: local.get("cv-prefs", null), exclude_ids: seen };
}

// Clear everything this site stored (Saved page).
export function clearAll() {
  ["cv-prefs", "cv-views", "cv-saved", "cv-valuations", "ae-my-listings"].forEach((k) => localStorage.removeItem(k));
}
