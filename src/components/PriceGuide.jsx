import { DEFAULT_SPREAD, priceAtPercentile } from "../engine/features.js";
import { money } from "../lib/api";

// Asking prices by where they'd sit among real prices of similar cars (the deal labels use the same
// percentiles, see engine/features.js), with the asking price marked.
const bands = ([lo, hi]) => [
  { tier: "A", label: "Great deal", from: 0, to: lo },
  { tier: "B", label: "Good", from: lo, to: 0.25 },
  { tier: "C", label: "Typical", from: 0.25, to: 0.75 },
  { tier: "D", label: "High", from: 0.75, to: hi },
  { tier: "F", label: "Overpriced", from: hi, to: 1 },
];
// rounded to $50 in the direction that keeps each statement true ("under $X" rounds down...)
const down = (v) => Math.floor(v / 50) * 50;
const up = (v) => Math.ceil(v / 50) * 50;

export default function PriceGuide({ estimate, asking, spread, outer = [0.1, 0.9] }) {
  if (!estimate) return null;
  const qv = spread || DEFAULT_SPREAD;
  const at = (q) => priceAtPercentile(estimate, qv, q);
  // the bar spans the 5th to 95th percentile price; band widths follow the prices
  const lo = at(0.05) * 0.97, hi = at(0.95) * 1.03;
  const pos = (v) => ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * 100;
  const edge = (q) => (q <= 0 ? lo : q >= 1 ? hi : at(q));
  return (
    <div className="pguide">
      <div className="pguide-bar" role="img" aria-label={`Typical asking prices for this car: ${money(up(at(0.25)))} to ${money(down(at(0.75)))}`}>
        {bands(outer).map((b) => (
          <span key={b.tier} className={`pg pg-${b.tier}`} style={{ left: `${pos(edge(b.from))}%`, width: `${pos(edge(b.to)) - pos(edge(b.from))}%` }}>
            <i>{b.label}</i>
          </span>
        ))}
        {asking > 0 && <span className="pg-ask" style={{ left: `${pos(asking)}%` }} title={`Asking ${money(asking)}`} />}
      </div>
      <div className="pguide-legend">
        <span>
          Great deal under <b>{money(down(at(outer[0])))}</b>
        </span>
        <span>
          Typical <b>{money(up(at(0.25)))}–{money(down(at(0.75)))}</b>
        </span>
        <span>
          Overpriced over <b>{money(up(at(outer[1])))}</b>
        </span>
      </div>
      <p className="muted small">Based on how far 2021 asking prices of similar cars landed from our estimate, moved to today's market level. Half of them fall in the typical range.</p>
    </div>
  );
}
