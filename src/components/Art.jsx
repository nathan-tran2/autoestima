import { useEffect, useId, useRef, useState } from "react";
import { money } from "../lib/api";

// Drawn cars, gauges, and the interactive hero. Everything here is SVG we draw in code,
// so every listing has a picture even when no photo exists.

// ---- paint ------------------------------------------------------------------------------
export const PAINT = {
  white: "#e9e7e2",
  black: "#1b1c1f",
  silver: "#a9adb3",
  grey: "#6f747c",
  blue: "#1f3f8f",
  red: "#c4161c",
  green: "#1f4d3a",
  brown: "#5a3a26",
  yellow: "#e2b31f",
  orange: "#de5a12",
  purple: "#4b2a6b",
  custom: "#2b6f7a",
};
// [name, hex, the paint_color it matches in our listings]
export const FINISHES = [
  ["Pearl White", "#eeece8", "white"],
  ["Solid Black", "#1b1c1f", "black"],
  ["Quicksilver", "#a9adb3", "silver"],
  ["Stealth Grey", "#4c5058", "grey"],
  ["Deep Blue", "#1d3f86", "blue"],
  ["Ultra Red", "#b5121b", "red"],
  ["Forest Green", "#1f4d3a", "green"],
];
const SPARE = ["#c4161c", "#1f3f8f", "#4c5058", "#a9adb3", "#1b1c1f", "#e9e7e2", "#1f4d3a", "#de5a12"];

function hash(s) {
  let h = 7;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
export function paintFor(car) {
  const p = PAINT[(car?.paint_color || "").toLowerCase()];
  return p || SPARE[hash(`${car?.manufacturer}${car?.model}`) % SPARE.length];
}
function mix(hex, to, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = to === "white" ? 0xffffff : 0;
  const ch = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// ---- body shapes ------------------------------------------------------------------------
// The car faces right. rx/fx: rear/front ends; bR/bF: rear deck and hood heights; roofY;
// roofR/roofF: where the roof starts and ends; cR: where the rear glass meets the deck;
// aF: where the windshield meets the hood; w: wheel centers.
const SHAPES = {
  sedan: { rx: 26, fx: 374, bR: 78, bF: 82, roofY: 40, roofR: 160, roofF: 246, cR: 104, aF: 296, w: [94, 300] },
  coupe: { rx: 26, fx: 376, bR: 80, bF: 86, roofY: 46, roofR: 170, roofF: 232, cR: 92, aF: 296, w: [96, 302] },
  sport: { rx: 22, fx: 380, bR: 80, bF: 92, roofY: 52, roofR: 168, roofF: 222, cR: 70, aF: 300, w: [98, 306] },
  hatchback: { rx: 44, fx: 362, bR: 74, bF: 82, roofY: 36, roofR: 92, roofF: 236, cR: 52, aF: 290, w: [104, 290] },
  wagon: { rx: 26, fx: 374, bR: 74, bF: 82, roofY: 38, roofR: 56, roofF: 244, cR: 34, aF: 296, w: [96, 300] },
  SUV: { rx: 30, fx: 372, bR: 66, bF: 70, roofY: 24, roofR: 60, roofF: 254, cR: 40, aF: 300, w: [96, 300] },
  pickup: { rx: 18, fx: 382, bR: 66, bF: 68, roofY: 22, roofR: 168, roofF: 262, cR: 160, aF: 306, w: [84, 306], bed: true },
  van: { rx: 30, fx: 374, bR: 58, bF: 76, roofY: 18, roofR: 40, roofF: 266, cR: 32, aF: 336, w: [92, 306] },
};
const ALIAS = { truck: "pickup", offroad: "SUV", "mini-van": "van", bus: "van", convertible: "coupe", other: "sedan" };
export const shapeOf = (type) => (SHAPES[type] ? type : ALIAS[type] || "sedan");

const SILL = 118;
function bodyPath(s) {
  const { rx, fx, bR, bF, roofY, roofR, roofF, cR, aF } = s;
  return [
    `M${rx},${SILL}`,
    `L${rx},${bR + 10} Q${rx},${bR} ${rx + 14},${bR}`,
    `L${cR},${bR}`,
    `C${cR + 18},${bR - 4} ${roofR - 12},${roofY} ${roofR},${roofY}`,
    `L${roofF},${roofY}`,
    `C${roofF + 18},${roofY} ${aF - 16},${bF - 6} ${aF},${bF}`,
    `L${fx - 22},${bF + 4} Q${fx},${bF + 8} ${fx},${bF + 24}`,
    `L${fx},${SILL} Z`,
  ].join(" ");
}
function glassPath(s) {
  const { bR, bF, roofY, roofR, roofF, cR, aF } = s;
  const y = roofY + 7;
  const x0 = Math.max(cR + 12, roofR - 34);
  return `M${x0},${bR - 3} C${x0 + 14},${bR - 8} ${roofR - 6},${y} ${roofR + 8},${y} L${roofF - 6},${y} C${roofF + 10},${y} ${aF - 22},${bF - 8} ${aF - 12},${bF - 3} Z`;
}

function Wheel({ x, r = 23, spin, rimId }) {
  return (
    <g transform={`translate(${x} ${SILL + 2})`}>
      <circle r={r + 5} fill="#0a0a0b" />
      <circle r={r} fill="#151517" />
      <circle r={r - 7} fill={`url(#${rimId})`} />
      <g>
        {[0, 72, 144, 216, 288].map((a) => (
          <rect key={a} x={-2.2} y={-(r - 8)} width={4.4} height={r - 10} rx={1.5} fill="#2a2c30" transform={`rotate(${a})`} />
        ))}
        {spin && <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="0.9s" repeatCount="indefinite" />}
      </g>
      <circle r={4.5} fill="#2a2c30" />
      <circle r={r - 7} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="1" />
    </g>
  );
}

// A painted car illustration. `type` is a body type from our data; `paint` a hex color.
export function PaintedCar({ type = "sedan", paint = "#c4161c", spin = false, shadow = true, className = "", title }) {
  const id = useId().replace(/:/g, "");
  const s = SHAPES[shapeOf(type)];
  const dark = mix(paint, "black", 0.45);
  const light = mix(paint, "white", 0.32);
  const pillar = (s.roofR + s.roofF) / 2;
  return (
    <svg className={`painted-car ${className}`} viewBox="0 0 400 160" role="img" aria-label={title || `${type} illustration`}>
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.42" stopColor={paint} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8fa3b8" />
          <stop offset="0.55" stopColor="#1d2733" />
          <stop offset="1" stopColor="#0d1218" />
        </linearGradient>
        <radialGradient id={`r${id}`}>
          <stop offset="0" stopColor="#f2f3f5" />
          <stop offset="0.7" stopColor="#9a9ea6" />
          <stop offset="1" stopColor="#55585e" />
        </radialGradient>
        <linearGradient id={`h${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <path d={bodyPath(s)} />
        </clipPath>
      </defs>
      {shadow && <ellipse cx="200" cy={SILL + 26} rx="182" ry="9" fill="rgba(0,0,0,.45)" className="car-shadow" />}
      {s.w.map((x) => (
        <circle key={x} cx={x} cy={SILL + 2} r="31" fill="#0a0a0b" />
      ))}
      <path d={bodyPath(s)} fill={`url(#b${id})`} />
      <g clipPath={`url(#c${id})`}>
        {s.w.map((x) => (
          <circle key={x} cx={x} cy={SILL + 2} r="30" fill="#0a0a0b" />
        ))}
        <rect x="0" y={SILL - 8} width="400" height="14" fill="rgba(0,0,0,.35)" />
        <path d={`M${s.rx + 18},${s.bR + 16} L${s.fx - 26},${s.bF + 14}`} stroke="rgba(255,255,255,.28)" strokeWidth="1.4" />
        <rect className="sweep" x="-120" y="0" width="90" height="160" fill={`url(#h${id})`} transform="skewX(-18)" />
      </g>
      <path d={glassPath(s)} fill={`url(#g${id})`} />
      <rect x={pillar - 3} y={s.roofY + 4} width="6" height={Math.max(s.bR, s.bF) - s.roofY} fill={dark} />
      {s.bed && <rect x={s.rx + 6} y={s.bR - 2} width={s.cR - s.rx - 14} height="4" fill={dark} />}
      <line x1={pillar} y1={s.bR + 4} x2={pillar + 6} y2={SILL - 10} stroke="rgba(0,0,0,.35)" strokeWidth="1.2" />
      <rect x={pillar + 14} y={s.bR + 12} width="14" height="3" rx="1.5" fill="rgba(0,0,0,.4)" />
      <path d={`M${s.fx - 4},${s.bF + 14} q-16,-4 -26,-1 l2,6 q14,0 24,-1 z`} fill="#f4f1e4" className="headlight" />
      <rect x={s.rx} y={s.bR + 8} width="7" height="11" rx="2" fill="#e01920" className="taillight" />
      {s.w.map((x) => (
        <Wheel key={x} x={x} spin={spin} rimId={`r${id}`} />
      ))}
    </svg>
  );
}

// ---- tachometer / speedometer -------------------------------------------------------------
const polar = (cx, cy, r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1}`;
};
const A0 = 135;
const SWEEP = 270;

function useEased(target, ms = 1100) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf;
    const tick = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const x = a + (target - a) * e;
      from.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

// Speedometer for a valuation: needle at the estimate, shaded likely range, optional asking-price tick.
export function ValueGauge({ estimate, low, high, asking }) {
  const top = Math.max(high, asking || 0) * 1.25;
  const step = top > 120000 ? 25000 : top > 50000 ? 10000 : top > 20000 ? 5000 : 2500;
  const max = Math.ceil(top / step) * step;
  const ang = (v) => A0 + (Math.max(0, Math.min(v, max)) / max) * SWEEP;
  const shown = useEased(estimate);
  const ticks = [];
  for (let v = 0; v <= max + 1; v += step / 2) ticks.push(v);
  return (
    <svg className="gauge" viewBox="0 0 300 290" role="img" aria-label={`Estimated value ${money(estimate)}`}>
      <path d={arc(150, 150, 118, A0, A0 + SWEEP)} className="g-track" />
      <path d={arc(150, 150, 118, ang(low), ang(high))} className="g-range" />
      <path d={arc(150, 150, 118, ang(max * 0.86), A0 + SWEEP)} className="g-red" />
      {ticks.map((v) => {
        const major = v % step === 0;
        const [x0, y0] = polar(150, 150, major ? 100 : 106, ang(v));
        const [x1, y1] = polar(150, 150, 112, ang(v));
        const [tx, ty] = polar(150, 150, 84, ang(v));
        return (
          <g key={v}>
            <line x1={x0} y1={y0} x2={x1} y2={y1} className={major ? "g-tick major" : "g-tick"} />
            {major && (
              <text x={tx} y={ty + 4} className="g-num">
                {v >= 1000 ? `${Math.round(v / 1000)}` : v}
              </text>
            )}
          </g>
        );
      })}
      {asking > 0 && (
        <g>
          <line {...lineAt(ang(asking), 122, 136)} className="g-ask" />
          <text {...textAt(ang(asking), 148)} className="g-ask-t">
            ASK
          </text>
        </g>
      )}
      <g transform={`rotate(${ang(shown)} 150 150)`}>
        <path d="M150,145 L262,150 L150,155 Z" className="g-needle" />
      </g>
      <circle cx="150" cy="150" r="12" className="g-hub" />
      <text x="150" y="250" className="g-read">
        {money(Math.round(shown / 50) * 50)}
      </text>
      <text x="150" y="274" className="g-unit">
        × $1,000 · LIKELY {money(low)}–{money(high)}
      </text>
    </svg>
  );
}
function lineAt(a, r0, r1) {
  const [x1, y1] = polar(150, 150, r0, a);
  const [x2, y2] = polar(150, 150, r1, a);
  return { x1, y1, x2, y2 };
}
function textAt(a, r) {
  const [x, y] = polar(150, 150, r, a);
  return { x, y: y + 4 };
}

// Small rev counter (unused on the current home page).
export function Tach({ rev = 0 }) {
  const v = useEased(0.9 + rev * 7.1, 500);
  const ang = A0 + (v / 9) * SWEEP;
  return (
    <svg className="tach" viewBox="0 0 160 160" aria-hidden="true">
      <path d={arc(80, 80, 66, A0, A0 + SWEEP)} className="g-track" />
      <path d={arc(80, 80, 66, A0 + (7 / 9) * SWEEP, A0 + SWEEP)} className="g-red" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
        const a = A0 + (n / 9) * SWEEP;
        const [x0, y0] = polar(80, 80, 56, a);
        const [x1, y1] = polar(80, 80, 62, a);
        const [tx, ty] = polar(80, 80, 45, a);
        return (
          <g key={n}>
            <line x1={x0} y1={y0} x2={x1} y2={y1} className="g-tick major" />
            <text x={tx} y={ty + 4} className={`g-num ${n >= 7 ? "red" : ""}`}>
              {n}
            </text>
          </g>
        );
      })}
      <g transform={`rotate(${ang} 80 80)`}>
        <path d="M80,77 L140,80 L80,83 Z" className="g-needle" />
      </g>
      <circle cx="80" cy="80" r="7" className="g-hub" />
      <text x="80" y="122" className="g-unit">
        ×1000 RPM
      </text>
    </svg>
  );
}

// ---- numbers that count up when they scroll into view -------------------------------------
export function CountUp({ value, format = (v) => Math.round(v).toLocaleString(), ms = 1400 }) {
  const ref = useRef(null);
  const [go, setGo] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return setGo(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setGo(true), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const v = useEased(go ? value : 0, ms);
  return <span ref={ref}>{format(v)}</span>;
}

// ---- configurator: repaint a car, then shop that color and body style ----------------------
const BODIES = [
  ["sedan", "Sedan"],
  ["SUV", "SUV"],
  ["pickup", "Pickup"],
  ["coupe", "Coupe"],
];
export function Configurator({ onShop }) {
  const [paint, setPaint] = useState(() => {
    try {
      return localStorage.getItem("rl-paint") || FINISHES[5][1];
    } catch {
      return FINISHES[5][1];
    }
  });
  const [body, setBody] = useState("SUV");
  useEffect(() => {
    try {
      localStorage.setItem("rl-paint", paint);
    } catch {
      /* ignore */
    }
  }, [paint]);
  const finish = FINISHES.find(([, h]) => h === paint);
  const name = finish?.[0] || "Custom paint";
  const plural = body === "SUV" ? "SUVs" : `${BODIES.find(([b]) => b === body)[1].toLowerCase()}s`;
  return (
    <section className="config">
      <div className="config-stage">
        <PaintedCar type={body === "coupe" ? "sport" : body} paint={paint} title={`${name} ${body}`} />
      </div>
      <div className="config-side">
        <div>
          <h2>Find it in your color</h2>
          <p className="muted">Pick a paint and a body style, then see every listing that matches.</p>
        </div>
        <div className="config-group">
          <span>Paint</span>
          <div className="swatches" role="radiogroup" aria-label="Paint">
            {FINISHES.map(([n, h]) => (
              <button key={n} role="radio" aria-checked={paint === h} title={n} className={`swatch ${paint === h ? "on" : ""}`} style={{ background: h }} onClick={() => setPaint(h)} />
            ))}
            <label className={`swatch custom ${finish ? "" : "on"}`} title="Any color">
              <input type="color" value={paint} onChange={(e) => setPaint(e.target.value)} />
            </label>
          </div>
          <div className="finish-name">{name}</div>
        </div>
        <div className="config-group">
          <span>Body style</span>
          <div className="seg">
            {BODIES.map(([b, label]) => (
              <button key={b} className={body === b ? "on" : ""} onClick={() => setBody(b)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <button className="btn btn-red btn-lg" onClick={() => onShop({ type: body, color: finish?.[2] })}>
          Shop {finish ? `${finish[2]} ` : ""}
          {plural}
        </button>
      </div>
    </section>
  );
}
