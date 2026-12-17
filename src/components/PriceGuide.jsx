import { TIERS } from "../engine/features.js";
import { money } from "../lib/api";

// Asking prices that would rate as each deal label for this car, with the asking price marked.
const BANDS = [
  { tier: "A", label: "Great deal", from: 0, to: TIERS[1][0] },
  { tier: "B", label: "Good", from: TIERS[1][0], to: TIERS[2][0] },
  { tier: "C", label: "Fair", from: TIERS[2][0], to: TIERS[3][0] },
  { tier: "D", label: "Pricey", from: TIERS[3][0], to: TIERS[4][0] },
  { tier: "F", label: "Overpriced", from: TIERS[4][0], to: Infinity },
];
const round = (v) => Math.round(v / 50) * 50;

export default function PriceGuide({ estimate, asking }) {
  if (!estimate) return null;
  // the bar spans 70%-130% of the estimate; widths follow the band edges inside it
  const lo = 0.7, hi = 1.3;
  const pos = (r) => ((Math.min(Math.max(r, lo), hi) - lo) / (hi - lo)) * 100;
  const ask = asking > 0 ? asking / estimate : null;
  return (
    <div className="pguide">
      <div className="pguide-bar" role="img" aria-label={`Fair asking price ${money(round(estimate * TIERS[2][0]))} to ${money(round(estimate * TIERS[3][0]))}`}>
        {BANDS.map((b) => (
          <span key={b.tier} className={`pg pg-${b.tier}`} style={{ left: `${pos(Math.max(b.from, lo))}%`, width: `${pos(Math.min(b.to, hi)) - pos(Math.max(b.from, lo))}%` }}>
            <i>{b.label}</i>
          </span>
        ))}
        {ask != null && <span className="pg-ask" style={{ left: `${pos(ask)}%` }} title={`Asking ${money(asking)}`} />}
      </div>
      <div className="pguide-legend">
        <span>
          Great deal under <b>{money(round(estimate * TIERS[1][0]))}</b>
        </span>
        <span>
          Fair <b>{money(round(estimate * TIERS[2][0]))}–{money(round(estimate * TIERS[3][0]))}</b>
        </span>
        <span>
          Overpriced over <b>{money(round(estimate * TIERS[4][0]))}</b>
        </span>
      </div>
    </div>
  );
}
