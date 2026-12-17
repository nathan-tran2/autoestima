import { TIERS } from "../engine/features.js";
import { money } from "../lib/api";

// Asking prices that would rate as each deal label for this car, with the asking price marked.
// Same four labels the deal tags use (see names.js): 1.05-1.15x ("D") counts as overpriced too.
const BANDS = [
  { tier: "A", label: "Great deal", from: 0, to: TIERS[1][0] },
  { tier: "B", label: "Good", from: TIERS[1][0], to: TIERS[2][0] },
  { tier: "C", label: "Fair", from: TIERS[2][0], to: TIERS[3][0] },
  { tier: "F", label: "Overpriced", from: TIERS[3][0], to: Infinity },
];
// rounded to $50 in the direction that keeps each statement true ("under $X" rounds down...)
const down = (v) => Math.floor(v / 50) * 50;
const up = (v) => Math.ceil(v / 50) * 50;

export default function PriceGuide({ estimate, asking }) {
  if (!estimate) return null;
  // the bar spans 70%-130% of the estimate; widths follow the band edges inside it
  const lo = 0.7, hi = 1.3;
  const pos = (r) => ((Math.min(Math.max(r, lo), hi) - lo) / (hi - lo)) * 100;
  const ask = asking > 0 ? asking / estimate : null;
  return (
    <div className="pguide">
      <div className="pguide-bar" role="img" aria-label={`Fair asking price ${money(up(estimate * TIERS[2][0]))} to ${money(down(estimate * TIERS[3][0]))}`}>
        {BANDS.map((b) => (
          <span key={b.tier} className={`pg pg-${b.tier}`} style={{ left: `${pos(Math.max(b.from, lo))}%`, width: `${pos(Math.min(b.to, hi)) - pos(Math.max(b.from, lo))}%` }}>
            <i>{b.label}</i>
          </span>
        ))}
        {ask != null && <span className="pg-ask" style={{ left: `${pos(ask)}%` }} title={`Asking ${money(asking)}`} />}
      </div>
      <div className="pguide-legend">
        <span>
          Great deal under <b>{money(down(estimate * TIERS[1][0]))}</b>
        </span>
        <span>
          Fair <b>{money(up(estimate * TIERS[2][0]))}–{money(down(estimate * TIERS[3][0]))}</b>
        </span>
        <span>
          Overpriced over <b>{money(up(estimate * TIERS[3][0]))}</b>
        </span>
      </div>
    </div>
  );
}
