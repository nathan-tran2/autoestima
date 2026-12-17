import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { STATES } from "../components/CarForm";
import { Display, Kicker, Silhouette } from "../components/ui";
import { getMeta, makeName } from "../lib/api";
import { getPrefs, savePrefs } from "../lib/store";

const POPULAR = ["toyota", "honda", "ford", "chevrolet", "nissan", "jeep", "ram", "subaru", "hyundai", "kia", "gmc", "bmw", "mercedes-benz", "audi", "lexus", "volkswagen", "mazda", "dodge", "tesla", "acura", "cadillac", "volvo", "porsche", "mini"];

const STEPS = [
  {
    key: "use_case", q: "What's the car mostly for?", kind: "one",
    options: [["first", "First car", "Cheap, safe, easy to own"], ["commute", "Daily commute", "Good on gas, comfortable"], ["family", "Family hauler", "Room for people and stuff"], ["work", "Work & towing", "Bed, hitch, hauling"], ["fun", "Weekend fun", "Fast, sporty, top down"], ["offroad", "Off-road", "Trails, snow, 4×4"]],
  },
  {
    key: "types", q: "Which body styles do you like?", hint: "Pick as many as you want.", kind: "many",
    options: [["sedan", "Sedan"], ["SUV", "SUV"], ["pickup", "Pickup"], ["hatchback", "Hatchback"], ["coupe", "Coupe"], ["convertible", "Convertible"], ["wagon", "Wagon"], ["mini-van", "Minivan"], ["van", "Van"]],
    art: true,
  },
  { key: "makes", q: "Any brands you love?", hint: "Pick a few, or skip if you're open to anything.", kind: "makes" },
  {
    key: "budget", q: "What's your budget?", kind: "one",
    options: [[{ min: 0, max: 10000 }, "Under $10k"], [{ min: 10000, max: 20000 }, "$10k – $20k"], [{ min: 20000, max: 30000 }, "$20k – $30k"], [{ min: 30000, max: 50000 }, "$30k – $50k"], [{ min: 50000, max: 150000 }, "$50k+"]],
  },
  {
    key: "max_miles", q: "How many miles is too many?", kind: "one",
    options: [[40000, "Under 40k", "Basically new"], [80000, "Under 80k", "Lots of life left"], [120000, "Under 120k", "Good value zone"], [180000, "Under 180k", "Cheap and cheerful"], [null, "Doesn't matter", ""]],
  },
  {
    key: "min_year", q: "How new should it be?", kind: "one",
    options: [[2018, "2018 or newer"], [2014, "2014 or newer"], [2010, "2010 or newer"], [null, "Any year"]],
  },
  {
    key: "fuels", q: "Fuel?", hint: "Pick any that work for you.", kind: "many",
    options: [["gas", "Gas"], ["hybrid", "Hybrid"], ["electric", "Electric"], ["diesel", "Diesel"]],
  },
  {
    key: "drive", q: "Do you need all-wheel or 4-wheel drive?", kind: "one",
    options: [["4wd", "Yes, AWD / 4WD", "Snow, rain, trails"], ["fwd", "Front-wheel is fine", "Most commuters"], ["rwd", "Rear-wheel", "Sporty or towing"], ["any", "No preference", ""]],
  },
  {
    key: "priorities", q: "What matters most?", hint: "Pick up to two.", kind: "many", max: 2,
    options: [["deal", "The best deal", "Priced under what it's worth"], ["price", "Lowest price", "Cheapest that fits"], ["low_miles", "Low miles", "Less wear"], ["newer", "Newer year", "Newer tech and safety"]],
  },
  { key: "state", q: "Where are you shopping?", hint: "Prices vary by state. We'll also pre-fill it when you value a car.", kind: "state" },
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default function Quiz({ user }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [i, setI] = useState(0);
  const [ans, setAns] = useState({ types: [], makes: [], fuels: [], priorities: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getMeta().then(setMeta).catch(() => {});
    getPrefs(user).then((p) => p && setAns((a) => ({ ...a, ...p }))).catch(() => {});
  }, [user]);

  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  const pickOne = (v) => {
    setAns((a) => ({ ...a, [step.key]: v }));
    if (!last) setTimeout(() => setI((n) => Math.min(n + 1, STEPS.length - 1)), 180);
  };
  const toggle = (key, v, max) =>
    setAns((a) => {
      const cur = a[key] || [];
      if (cur.includes(v)) return { ...a, [key]: cur.filter((x) => x !== v) };
      if (max && cur.length >= max) return { ...a, [key]: [...cur.slice(1), v] };
      return { ...a, [key]: [...cur, v] };
    });

  async function finish() {
    setSaving(true);
    setError("");
    try {
      const prefs = { ...ans };
      Object.keys(prefs).forEach((k) => (prefs[k] === null || prefs[k] === "" || (Array.isArray(prefs[k]) && !prefs[k].length)) && delete prefs[k]);
      if (prefs.drive === "any") delete prefs.drive;
      await savePrefs(user, prefs);
      nav("/for-you?fresh=1");
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }

  const makes = meta ? [...POPULAR.filter((m) => meta.manufacturers.includes(m)), ...meta.manufacturers.filter((m) => !POPULAR.includes(m))] : POPULAR;

  return (
    <div className="page quiz">
      <Kicker>{params.get("welcome") ? "Welcome · let's set up your feed" : `Pick your style · ${i + 1} of ${STEPS.length}`}</Kicker>
      <Display>{step.q.replace(/[?.]$/, "")}</Display>
      {step.hint && <p className="lede">{step.hint}</p>}
      <div className="progress">
        <span style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} />
      </div>

      {step.kind === "one" && (
        <div className="tiles">
          {step.options.map(([v, label, sub]) => (
            <button key={label} className={`tile ${same(ans[step.key], v) ? "on" : ""}`} onClick={() => pickOne(v)}>
              <b>{label}</b>
              {sub && <span>{sub}</span>}
            </button>
          ))}
        </div>
      )}

      {step.kind === "many" && (
        <div className={`tiles ${step.art ? "art" : ""}`}>
          {step.options.map(([v, label, sub]) => (
            <button key={v} className={`tile ${(ans[step.key] || []).includes(v) ? "on" : ""}`} onClick={() => toggle(step.key, v, step.max)}>
              {step.art && <Silhouette type={v} paint={(ans[step.key] || []).includes(v) ? "#c4161c" : "#6b6f76"} />}
              <b>{label}</b>
              {sub && <span>{sub}</span>}
            </button>
          ))}
        </div>
      )}

      {step.kind === "makes" && (
        <div className="chips big">
          {makes.map((m) => (
            <button key={m} className={`chip ${(ans.makes || []).includes(m) ? "on" : ""}`} onClick={() => toggle("makes", m)}>
              {makeName(m)}
            </button>
          ))}
        </div>
      )}

      {step.kind === "state" && (
        <select aria-label="Your state" className="state-select" value={ans.state || ""} onChange={(e) => setAns({ ...ans, state: e.target.value })}>
          <option value="">Skip</option>
          {STATES.map((s) => (
            <option key={s} value={s}>
              {s.toUpperCase()}
            </option>
          ))}
        </select>
      )}

      <div className="quiz-nav">
        <button className="btn btn-line" disabled={i === 0} onClick={() => setI(i - 1)}>
          ← Back
        </button>
        {!last ? (
          <button className="btn btn-dark" onClick={() => setI(i + 1)}>
            {step.kind === "one" && ans[step.key] === undefined ? "Skip" : "Next →"}
          </button>
        ) : (
          <button className="btn btn-red" onClick={finish} disabled={saving}>
            {saving ? "Saving…" : "Show my feed →"}
          </button>
        )}
      </div>
      {error && <div className="banner banner-error">{error}</div>}
      {!user && <p className="muted small">You're not signed in, so your answers stay in this browser.</p>}
    </div>
  );
}
