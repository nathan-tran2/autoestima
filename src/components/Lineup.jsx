import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, money } from "../lib/api";
import { CarPhoto } from "./ui";

// "Explore the lineup": body-style tabs and a sliding row of model cards, like the
// vehicle menus on Toyota, Lexus and Mercedes-Benz sites. Built from our listings.
export default function Lineup() {
  const [cats, setCats] = useState(null);
  const [tab, setTab] = useState(0);
  const row = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => {
    api("/lineup").then(setCats).catch(() => setCats([]));
  }, []);

  const onScroll = () => {
    const el = row.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  useEffect(() => {
    row.current?.scrollTo({ left: 0 });
    onScroll();
  }, [tab, cats]);
  const slide = (dir) => {
    const el = row.current;
    el?.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  if (!cats?.length) return null;
  const cat = cats[tab];
  return (
    <section className="lineup">
      <div className="lineup-head">
        <h2 className="serif">Explore the lineup</h2>
        <p className="muted">The most-listed models in our data, with what they typically sell for.</p>
      </div>
      <div className="lineup-tabs" role="tablist">
        {cats.map((c, i) => (
          <button key={c.key} role="tab" aria-selected={i === tab} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="lineup-rail">
        <button className="rail-arrow left" aria-label="Previous" disabled={edge.start} onClick={() => slide(-1)}>
          <svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        </button>
        <div className="lineup-row" ref={row} onScroll={onScroll}>
          {cat.models.map((m) => (
            <article key={m.family} className="model-card">
              <Link to={`/shop?family=${encodeURIComponent(m.family)}`} className="model-photo">
                <CarPhoto car={{ manufacturer: m.manufacturer, model: m.model, body: m.body }} width={960} />
              </Link>
              <div className="model-body">
                <div className="model-make">{m.make}</div>
                <h3 className="model-name serif">{m.name}</h3>
                <div className="model-price">
                  From <b>{money(m.from)}</b>
                </div>
                <div className="model-meta">
                  Typically {money(m.price)} · {m.count} for sale
                  {m.great > 0 && <span className="model-deals"> · {m.great} great deals</span>}
                </div>
                <div className="model-links">
                  <Link to={`/shop?family=${encodeURIComponent(m.family)}`} className="btn btn-dark btn-sm">
                    Shop {m.name}
                  </Link>
                  <Link to="/value" className="text-link">
                    Value yours ›
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
        <button className="rail-arrow right" aria-label="Next" disabled={edge.end} onClick={() => slide(1)}>
          <svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        </button>
      </div>
      <div className="lineup-foot">
        <Link to={`/shop?type=${cat.models[0]?.body || ""}`} className="text-link">
          See all {cat.count.toLocaleString()} {cat.label.toLowerCase()} ›
        </Link>
      </div>
    </section>
  );
}
