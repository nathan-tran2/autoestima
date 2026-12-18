// Cars whose prices today don't follow the 2021 data: exotic supercars, the Porsche 911/Cayman/Boxster
// line, the Nissan GT-R and track or collector trims. Checked on current dealer ads (model/collector_check.mjs):
// for these the model came out about half of asking, and one shared correction didn't fit them (a 2015
// Ferrari California was 16% low, a 458 Italia 70% low; leave-one-model-out a shared factor left the 458 39% low
// and put the California 107% high). So the app doesn't pretend: it flags them, drops
// the deal labels and points to today's ads. The rule was written down before the Autotrader test;
// Cayman/Boxster were added after it (see About).
export const COLLECTOR_MAKES = ["ferrari", "lamborghini", "mclaren", "bugatti", "pagani", "koenigsegg"];
export const COLLECTOR_FAMILIES = { porsche: ["911", "cayman", "boxster", "718"], nissan: ["gt-r", "gtr"] };
// "turbo s" was on the first list; it only ever matched 911s (already flagged), and it would wrongly flag a
// Cayenne or Panamera Turbo S, which lose value like other luxury SUVs and sedans
export const COLLECTOR_TRIMS = ["gt2", "gt3", "gt4", "zl1", "z06", "zr1", "hellcat", "demon", "gt350", "gt500"];
// added after the Autotrader test (2015 Caymans came out 50% low); not yet checked on fresh ads
export const ADDED_AFTER_TEST = { porsche: ["cayman", "boxster", "718"] };

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9\- ]/g, " ").replace(/\s+/g, " ").trim();

// null, or { kind: "make" | "family" | "trim", key, label } saying why this car is flagged
export function collectorCheck(make, model, trim = "", { frozen = false } = {}) {
  const mk = norm(make) === "land rover" ? "rover" : norm(make);
  const md = norm(model);
  const words = `${md} ${norm(trim)}`.trim();
  if (COLLECTOR_MAKES.includes(mk)) return { kind: "make", key: `${mk}|${md.split(" ")[0]}`, label: "exotic" };
  const fam = md.split(" ")[0];
  const fams = (COLLECTOR_FAMILIES[mk] || []).filter((f) => !(frozen && ADDED_AFTER_TEST[mk]?.includes(f)));
  if (fams.includes(fam)) return { kind: "family", key: `${mk}|${fam}`, label: "collector" };
  const t = COLLECTOR_TRIMS.find((x) => new RegExp(`(^|[^a-z0-9])${x.replace(" ", "\\s")}`).test(words));
  if (t) return { kind: "trim", key: `${mk}|${fam}|${t}`, label: t.toUpperCase().replace("HELLCAT", "Hellcat").replace("DEMON", "Demon") };
  return null;
}

// "2026-12-18" -> "Dec 18, 2026"
export function fmtDay(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? String(iso ?? "") : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
