import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RecFeed } from "../components/Feeds";
import { Configurator, CountUp } from "../components/Art";
import Lineup from "../components/Lineup";
import { CarPhoto, Display, Kicker, ListingModal, gapOf } from "../components/ui";
import { api, getMeta, load, makeName, miles, modelName, money, numberWord, warmPriceModel } from "../lib/api";
import { compareQuery, valueQuery } from "../lib/share";

// Free-licensed footage from Wikimedia Commons, streamed from there (credit shown on the video).
const HERO_VIDEO = {
  src: "https://upload.wikimedia.org/wikipedia/commons/transcoded/e/ea/Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm/Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm.1080p.vp9.webm",
  small: "https://upload.wikimedia.org/wikipedia/commons/transcoded/e/ea/Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm/Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm.480p.vp9.webm",
  poster: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ea/Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm/1280px--Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm.jpg",
  page: "https://commons.wikimedia.org/wiki/File:Aerial_views_of_a_car_driving_in_snow_through_a_forest.webm",
  credit: "Video: Vladislav Sanikovich, CC BY 3.0",
};

function HeroVideo({ active }) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const narrow = typeof window !== "undefined" && window.innerWidth < 760;
  // a phone on a data saver gets the still, not a looping video
  const saveData = typeof navigator !== "undefined" && !!navigator.connection?.saveData;
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) v.play?.().catch(() => {});
    else v.pause?.();
  }, [active]);
  if (failed || reduce || saveData) return <img className="panel-media" src={HERO_VIDEO.poster} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />;
  return (
    <video
      ref={ref}
      className="panel-media"
      src={narrow ? HERO_VIDEO.small : HERO_VIDEO.src}
      poster={HERO_VIDEO.poster}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      onError={() => setFailed(true)}
    />
  );
}

const SLIDE_MS = 8000;

// Full-screen hero that rotates like Toyota's and Lexus's: the film first, then today's best deals.
function HeroCarousel({ deals, onOpen }) {
  const slides = [{ kind: "film" }, ...deals.map((car) => ({ kind: "deal", car }))];
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || slides.length < 2) return;
    const t = setTimeout(() => setI((n) => (n + 1) % slides.length), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, paused, slides.length]);

  return (
    <section className="hero-x" aria-roledescription="carousel">
      {slides.map((sl, n) => (
        <div key={n} className={`hero-slide ${n === i ? "on" : ""}`} aria-hidden={n !== i}>
          {sl.kind === "film" ? <HeroVideo active={n === i} /> : <CarPhoto car={sl.car} className="panel-media" width={1920} eager={n === 1} />}
          <div className="hero-copy">
            {sl.kind === "film" ? (
              <>
                <div className="eyebrow">Used-car pricing, by machine learning</div>
                <h1 className="serif">Know what it's worth.</h1>
                <p>Check an asking price, value your car, or compare your next one. Free, no account, and it runs in your browser.</p>
                <div className="hero-cta">
                  <button
                    className="btn btn-light btn-lg"
                    onClick={() => {
                      document.getElementById("check")?.scrollIntoView({ behavior: "smooth", block: "center" });
                      setTimeout(() => document.getElementById("quick-text")?.focus({ preventScroll: true }), 400);
                    }}
                  >
                    Check a Price
                  </button>
                  <Link to="/value" className="btn btn-outline-light btn-lg">
                    Value My Car
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="eyebrow">A great price in our 2021 data</div>
                <h2 className="serif">
                  {sl.car.year} {makeName(sl.car.manufacturer)} {modelName(sl.car.model)}
                </h2>
                <p>
                  {money(sl.car.price)} · {money(gapOf(sl.car))} under our estimate · {miles(sl.car.odometer)}
                </p>
                <div className="hero-cta">
                  <button className="btn btn-light btn-lg" onClick={() => onOpen(sl.car)}>
                    View 2021 Listing
                  </button>
                  <Link to="/deals" className="btn btn-outline-light btn-lg">
                    More 2021 Deals
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      ))}
      <div className="hero-dots">
        {slides.map((sl, n) => (
          <button key={n} className={`hero-dot ${n === i ? "on" : ""} ${paused ? "paused" : ""}`} onClick={() => setI(n)} aria-label={`Slide ${n + 1}`}>
            <span style={{ animationDuration: `${SLIDE_MS}ms` }} />
          </button>
        ))}
        <button className="hero-pause" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play" : "Pause"}>
          {paused ? "▶" : "❚❚"}
        </button>
      </div>
      {i === 0 && (
        <a className="panel-credit" href={HERO_VIDEO.page} target="_blank" rel="noreferrer">
          {HERO_VIDEO.credit}
        </a>
      )}
    </section>
  );
}

function Discover() {
  const tiles = [
    { to: "/value", eyebrow: "Valuation", title: "What's my car worth?", car: { manufacturer: "toyota", model: "4runner", body: "SUV" } },
    { to: "/deals", eyebrow: "2021 deals", title: "Cars priced under value", car: { manufacturer: "ford", model: "mustang", body: "coupe" } },
    { to: "/sell", eyebrow: "Sell", title: "List yours in a minute", car: { manufacturer: "honda", model: "accord", body: "sedan" } },
  ];
  return (
    <section className="discover">
      {tiles.map((t) => (
        <Link key={t.to} to={t.to} className="discover-tile">
          <CarPhoto car={t.car} className="panel-media" width={1280} />
          <div className="discover-copy">
            <div className="eyebrow">{t.eyebrow}</div>
            <h3 className="serif">{t.title}</h3>
            <span className="text-link light">Learn more ›</span>
          </div>
        </Link>
      ))}
    </section>
  );
}

// One click each to the three things the app does best: price a common car and explain it, compare two
// SUVs over five years, and say plainly when it can't price a collector car.
const EXAMPLES = [
  { label: "2019 Civic EX asking $17,500", to: `/value?${valueQuery({ year: 2019, manufacturer: "honda", model: "Civic", trim: "EX", odometer: 52000 }, 17500)}` },
  {
    label: "2018 RAV4 vs. CR-V",
    to: `/compare?${compareQuery([
      { year: 2018, manufacturer: "toyota", model: "RAV4", trim: "XLE", odometer: 60000 },
      { year: 2018, manufacturer: "honda", model: "CR-V", trim: "EX", odometer: 60000 },
    ])}`,
  },
  { label: "2015 Porsche 911 GT3 (a car we flag)", to: `/value?${valueQuery({ year: 2015, manufacturer: "porsche", model: "911", trim: "GT3", odometer: 26000 })}` },
];

// The main job, right under the hero: paste an ad or a VIN and get a price check.
function QuickCheck() {
  const nav = useNavigate();
  const [text, setText] = useState("");
  const go = (e) => {
    e.preventDefault();
    if (!text.trim()) return nav("/value");
    try {
      sessionStorage.setItem("autoestima-paste", text); // handed to the Value page, not put in the URL
    } catch {}
    nav("/value?from=paste");
  };
  return (
    <section className="quick" id="check">
      <form onSubmit={go} className="quick-form">
        <label htmlFor="quick-text" className="quick-label">
          Check a price
        </label>
        <div className="quick-row">
          <input id="quick-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste an ad's text or a VIN" aria-describedby="quick-help" />
          <button className="btn btn-red">Check it →</button>
        </div>
        <p className="muted small" id="quick-help">
          Like “2016 Honda Civic EX, 85k miles, $11,500”. Or <Link to="/value">value a car by year, make and model, or from a photo</Link>, or <Link to="/compare">compare two or three cars</Link>.
        </p>
        <div className="examples" aria-label="Try an example">
          <span className="muted small">Try an example:</span>
          {EXAMPLES.map((x) => (
            <Link key={x.label} to={x.to} className="chip">
              {x.label}
            </Link>
          ))}
        </div>
      </form>
    </section>
  );
}

export default function Home({ user }) {
  const [meta, setMeta] = useState(null);
  const [deals, setDeals] = useState([]);
  const [profile, setProfile] = useState(null);
  const [open, setOpen] = useState(null);
  const nav = useNavigate();

  useEffect(() => {
    getMeta()
      .then((m) => {
        setMeta(m);
        // most visits go on to value a car: start loading the price model (~4 MB) while the visitor reads, as
        // the Value page does, unless the browser asks to save data or the connection is very slow
        const c = navigator.connection;
        if (!c?.saveData && !/(^|-)2g$/.test(c?.effectiveType || "")) setTimeout(warmPriceModel, 1500);
      })
      .catch(() => {});
    api("/hero")
      .then((r) => setDeals(r.items))
      .catch(() => {});
  }, []);

  // the all-ads test score (suspected payment prices included), the more conservative of the two
  const test = meta?.metrics?.find((r) => r.set === "test_all") || meta?.test_metrics;
  const [market, setMarket] = useState(null);
  useEffect(() => {
    load("market_live").then(setMarket).catch(() => {});
  }, []);
  // the cleanest test of the site as deployed: the Dec 19 Autotrader test, planned before collecting
  // (model/fresh_check.mjs); before it, the Dec 18 Cars.com test, then the reused Edmunds one
  const fc = market?.fresh_check;
  const fp = market?.fresh_pooled; // all the fresh tests together (model/fresh_pooled.mjs)
  const nTests = numberWord(Object.keys(fp?.tests || {}).length);
  const lc = market?.carscom_check || market?.listing_check;
  const shop = ({ type, color }) => {
    const p = new URLSearchParams();
    if (type) p.set("type", type);
    if (color) p.set("color", color);
    nav(`/shop?${p}`);
  };

  return (
    <>
      <HeroCarousel deals={deals} onOpen={setOpen} />

      <QuickCheck />

      <Lineup />

      <Configurator onShop={shop} />

      <section className="stats dark-band">
        <div>
          <b>
            <CountUp value={(meta?.trained_rows || 210000) / 1000} />k
          </b>
          <span>listings our price model learned from</span>
        </div>
        <div>
          <b>
            <CountUp value={test?.mape_med ?? 12.3} format={(v) => v.toFixed(1)} />%
          </b>
          <span>median miss on held-out 2021 listings</span>
        </div>
        <div>
          <b>
            <CountUp value={350} />+
          </b>
          <span>models photo ID can suggest</span>
        </div>
        {fp ? (
          <div>
            <b>
              <CountUp value={fp.median_miss} format={(v) => v.toFixed(1)} />%
            </b>
            <span>
              median miss on {fp.ads.toLocaleString()} fresh dealer ads in {nTests} tests; {fp.pasted.after.toFixed(1)}% after pasting 3 of today's ads
            </span>
          </div>
        ) : fc ? (
          <div>
            <b>
              <CountUp value={fc.result.median_miss} format={(v) => v.toFixed(1)} />%
            </b>
            <span>
              median miss on {fc.result.cars} fresh dealer ads for models we'd never tested; {fc.with_3_pasted_ads.median_miss_after}% after pasting 3 of today's ads
            </span>
          </div>
        ) : (
          <div>
            <b>
              <CountUp value={lc?.with_factors?.median_miss ?? 11.8} format={(v) => v.toFixed(1)} />%
            </b>
            <span>median miss on {lc?.with_factors?.cars ?? 138} current dealer ads{market?.carscom_check ? " (Cars.com, 9 cities)" : ""}</span>
          </div>
        )}
        <p className="stats-more">
          <Link to="/about">How we built and tested it →</Link>
        </p>
      </section>

      <Discover />

      <section className="page wide" id="feed">
        <div className="feed-head">
          <div>
            <Kicker>{profile && !profile.cold_start ? "Picked for you" : "Most-listed in our 2021 data"}</Kicker>
            <Display as="h2">For you</Display>
          </div>
          {profile && (
            <div className="feed-head-right">
              {profile.cold_start ? (
                <>
                  <span className="muted small">Tell us what you like and this feed is yours.</span>
                  <Link to="/quiz" className="btn btn-red">
                    Pick your style
                  </Link>
                </>
              ) : (
                <>
                  <span className="muted small">
                    {[profile.makes[0] && makeName(profile.makes[0].value), profile.types[0]?.value, profile.price && `${money(profile.price.low)}–${money(profile.price.high)}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <Link to="/for-you" className="btn btn-line btn-sm">
                    Your taste
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
        <RecFeed user={user} onProfile={setProfile} lazy />
      </section>
      <ListingModal car={open} user={user} onClose={() => setOpen(null)} onOpen={setOpen} />
    </>
  );
}
