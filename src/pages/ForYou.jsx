import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RecFeed } from "../components/Feeds";
import { Display, Kicker } from "../components/ui";
import { makeName, miles, money, title } from "../lib/api";

const PRIORITY = { deal: "Best deal", price: "Lowest price", low_miles: "Low miles", newer: "Newer year" };
const USE = { first: "First car", commute: "Daily commute", family: "Family hauler", work: "Work & towing", fun: "Weekend fun", offroad: "Off-road" };

export default function ForYou({ user }) {
  const [params] = useSearchParams();
  const [p, setP] = useState(null);

  return (
    <div className="page wide">
      <Kicker>{params.get("fresh") ? "Picked from your answers" : "Your feed"}</Kicker>
      <Display>For you</Display>

      {p && p.cold_start && (
        <div className="callout">
          <div>
            <Kicker>Teach it your taste</Kicker>
            <h3>Pick your style in two minutes, or just start saving cars.</h3>
            <p className="muted">Every car you open, ♥ save, or value tunes this feed. Until then it shows the best deals.</p>
          </div>
          <Link className="btn btn-red btn-lg" to="/quiz">
            Pick your style →
          </Link>
        </div>
      )}

      {p && !p.cold_start && (
        <div className="taste">
          <div className="taste-head">
            <div>
              <Kicker>Your taste</Kicker>
              <p className="muted small">
                {p.from_quiz && p.events ? `From your answers and ${p.events} cars you've opened, saved, or valued.` : p.from_quiz ? "From your answers. Open and ♥ save cars to sharpen it." : `From ${p.events} cars you've opened, saved, or valued.`}
              </p>
            </div>
            <Link to="/quiz" className="btn btn-line btn-sm">
              {p.from_quiz ? "Edit answers" : "Pick your style"}
            </Link>
          </div>
          <div className="taste-grid">
            {p.use_case && (
              <div>
                <div className="label">For</div>
                <div className="num-md">{USE[p.use_case]}</div>
              </div>
            )}
            {p.makes.length > 0 && (
              <div>
                <div className="label">Makes</div>
                <div className="chips">
                  {p.makes.slice(0, 4).map((m) => (
                    <span key={m.value} className="chip static">
                      {makeName(m.value)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {p.types.length > 0 && (
              <div>
                <div className="label">Body styles</div>
                <div className="chips">
                  {p.types.slice(0, 4).map((m) => (
                    <span key={m.value} className="chip static">
                      {title(m.value)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {p.price && (
              <div>
                <div className="label">Budget</div>
                <div className="num-md">
                  {money(p.price.low)} – {money(p.price.high)}
                </div>
              </div>
            )}
            {(p.max_odometer || p.min_year) && (
              <div>
                <div className="label">Miles & year</div>
                <div className="num-md">
                  {p.max_odometer ? `Under ${miles(p.max_odometer)}` : "Any miles"}
                  {p.min_year ? ` · ${p.min_year}+` : ""}
                </div>
              </div>
            )}
            {p.priorities?.length > 0 && (
              <div>
                <div className="label">Matters most</div>
                <div className="chips">
                  {p.priorities.map((k) => (
                    <span key={k} className="chip static">
                      {PRIORITY[k]}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <RecFeed user={user} onProfile={setP} />
    </div>
  );
}
