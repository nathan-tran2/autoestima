import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DEAL_LABEL, api, carName, dealOf, makeName, miles, modelName, money, title } from "../lib/api";
import { toggleLike, useLiked } from "../lib/likes";
import { photoMatch, sized, usePhoto } from "../lib/photos";
import { logView } from "../lib/store";
import { PaintedCar, paintFor } from "./Art";

// ---- type ----------------------------------------------------------------------------
export const Kicker = ({ children, className = "" }) => <div className={`kicker ${className}`}>{children}</div>;
export const Display = ({ children, as: Tag = "h1", className = "" }) => (
  <Tag className={`display ${className}`}>
    {children}
    <span className="dot">.</span>
  </Tag>
);

// ---- deal label: "Great deal · $3,200 under" ------------------------------------------
export function DealTag({ tier, gap, size = "sm" }) {
  const g = dealOf(tier);
  if (!g) return null;
  const amount = gap != null && Math.abs(gap) >= 100 ? `${money(Math.abs(gap))} ${gap > 0 ? "under" : "over"}` : null;
  return (
    <span className={`deal-tag deal-${g} deal-${size}`}>
      {DEAL_LABEL[g]}
      {amount && size !== "xs" && <em>{amount}</em>}
    </span>
  );
}
export const gapOf = (car) => (car.estimate != null && car.price != null ? car.estimate - car.price : null);

// ---- drawn cars when there's no photo ---------------------------------------------------
export function Silhouette({ type, paint, car }) {
  return <PaintedCar type={type || car?.type} paint={paint || (car ? paintFor(car) : "#6b6f76")} shadow={false} className="silhouette" />;
}

function PhotoNote({ car }) {
  const src = usePhoto(car);
  const name = carName(car);
  return (
    <div className="photo-note">
      {!src
        ? "Illustration · no photo of this model yet"
        : photoMatch(car)
          ? `Similar ${name}${car.paint_color && car.paint_color !== "unknown" ? `, ${car.paint_color}` : ""} · not the car for sale · Wikimedia Commons`
          : `Representative photo of the ${makeName(car.manufacturer)} ${modelName(car.model)} · not the car for sale · Wikimedia`}
    </div>
  );
}

// natural: let the photo keep its own shape (Pinterest-style feed)
// width: ask Wikimedia for a bigger thumbnail (e.g. 1920 for full-screen); falls back to the normal one.
export function CarPhoto({ car, className = "", natural = false, width, eager = false }) {
  const src = usePhoto(car);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    setFailed(0);
  }, [src]);
  const ok = src && failed < 2;
  const url = width && failed === 0 ? sized(src, width) : src;
  return (
    <div className={`car-photo ${natural && ok ? "natural" : ""} ${className}`}>
      {ok ? (
        <img src={url} alt={carName(car)} loading={eager ? "eager" : "lazy"} onError={() => setFailed((f) => (width && f === 0 ? 1 : 2))} />
      ) : (
        <div className="drawn">
          <PaintedCar type={car.body || car.type} paint={paintFor(car)} title={carName(car)} />
        </div>
      )}
    </div>
  );
}

export function Heart({ car, user, className = "" }) {
  const liked = useLiked(car.id);
  return (
    <button
      className={`heart ${liked ? "on" : ""} ${className}`}
      aria-label={liked ? "Unsave" : "Save"}
      title={liked ? "Saved" : "Save"}
      onClick={(e) => {
        e.stopPropagation();
        toggleLike(user, car);
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18">
        <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.6 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.6 0 5.7 3.5 4.5 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
      </svg>
    </button>
  );
}

// ---- pin card (Pinterest / Depop style) -------------------------------------------------
export function Pin({ car, user, onOpen, reason }) {
  return (
    <article className="pin" onClick={() => onOpen?.(car)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen?.(car)}>
      <div className="pin-img">
        <CarPhoto car={car} natural />
        <Heart car={car} user={user} className="pin-heart" />
        <div className="pin-tag">
          <DealTag tier={car.deal_tier} size="xs" />
        </div>
      </div>
      <div className="pin-body">
        <div className="pin-price">{money(car.price)}</div>
        <div className="pin-name">
          {car.year} {makeName(car.manufacturer)} {modelName(car.model)}
        </div>
        <div className="pin-meta">
          {miles(car.odometer)}
          {car.state ? ` · ${String(car.state).toUpperCase()}` : ""}
          {car.seller_name ? ` · @${car.seller_name}` : ""}
        </div>
        {reason && <div className="pin-why">{reason}</div>}
      </div>
    </article>
  );
}

// Columns filled left to right so appended items never reshuffle what's already on screen.
export function Masonry({ items, render, min = 230 }) {
  const ref = useRef(null);
  const [n, setN] = useState(4);
  useEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(([e]) => setN(Math.max(2, Math.floor((e.contentRect.width + 16) / (min + 16)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  const cols = Array.from({ length: n }, () => []);
  items.forEach((it, i) => cols[i % n].push(it));
  return (
    <div ref={ref} className="masonry">
      {cols.map((c, i) => (
        <div key={i} className="masonry-col">
          {c.map(render)}
        </div>
      ))}
    </div>
  );
}

export function MasonrySkeleton({ n = 12 }) {
  const h = [260, 200, 300, 230, 280, 210, 250, 320, 190, 270, 240, 300];
  return <Masonry items={Array.from({ length: n }, (_, i) => i)} render={(i) => <div key={i} className="pin skeleton" style={{ height: h[i % h.length] }} />} />;
}

// Calls onMore when scrolled near the bottom.
export function LoadMore({ onMore, busy, done }) {
  const ref = useRef(null);
  useEffect(() => {
    if (done) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && !busy && onMore(), { rootMargin: "600px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [onMore, busy, done]);
  return <div ref={ref} className="load-more">{busy ? <span className="spinner" /> : done ? <span className="muted small">That's everything.</span> : null}</div>;
}

// ---- listing view ---------------------------------------------------------------------------
export function ListingModal({ car, user, onClose, onOpen }) {
  const [similar, setSimilar] = useState([]);
  useEffect(() => {
    if (!car) return;
    logView(user, car).catch(() => {});
    setSimilar([]);
    api("/catalog", { params: { make: car.manufacturer, type: car.type !== "unknown" ? car.type : undefined, sort: "savings", sane: true, page_size: 9 } })
      .then((r) => setSimilar(r.items.filter((c) => c.id !== car.id).slice(0, 8)))
      .catch(() => {});
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [car, user]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!car) return null;
  const specs = [
    ["Mileage", miles(car.odometer)],
    ["Condition", car.condition],
    ["Title", car.title_status],
    ["Body", car.type],
    ["Drive", car.drive],
    ["Fuel", car.fuel],
    ["Transmission", car.transmission],
    ["Cylinders", car.cylinders],
    ["Color", car.paint_color],
    ["State", car.state && String(car.state).toUpperCase()],
  ].filter(([, v]) => v && v !== "unknown");
  const gap = gapOf(car);
  const odd = car.deal_ratio != null && (car.deal_ratio < 0.5 || car.deal_ratio > 1.8);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={carName(car)}>
        <button className="close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className="modal-grid">
          <div className="modal-left">
            <CarPhoto car={car} className="modal-photo" width={1280} eager />
            {!car.photo_url && <PhotoNote car={car} />}
          </div>
          <div className="modal-body">
            <Kicker>{makeName(car.manufacturer)}</Kicker>
            <h2 className="modal-title">
              {car.year} {modelName(car.model)}
            </h2>
            {car.seller_name && (
              <Link className="seller" to={`/seller/${car.user_id}`} onClick={onClose}>
                @{car.seller_name}
              </Link>
            )}
            <div className="modal-price">{money(car.price)}</div>
            <DealTag tier={car.deal_tier} gap={gap} size="lg" />
            <p className="muted small">Our model estimates {money(car.estimate)} for this car.</p>
            {odd && (
              <div className="banner banner-error small">
                {car.deal_ratio < 0.5
                  ? "Over 50% under our estimate is unusual. Check the title, condition, and photos in person; prices this low are often parts cars, typos, or scams."
                  : "Far above our estimate. It may be a rare trim, a modified car, or a typo."}
              </div>
            )}
            <dl className="specs">
              {specs.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{title(String(v))}</dd>
                </div>
              ))}
            </dl>
            {car.description && <p>{car.description}</p>}
            <div className="row gap wrap">
              <SaveButton car={car} user={user} />
              <Link
                className="btn btn-line"
                onClick={onClose}
                to={`/value?make=${encodeURIComponent(car.manufacturer)}&model=${encodeURIComponent(car.model)}&year=${car.year}&odometer=${car.odometer ?? ""}`}
              >
                Value one like it
              </Link>
            </div>
          </div>
        </div>
        {similar.length > 0 && (
          <div className="similar">
            <Kicker>More like this</Kicker>
            <div className="similar-row">
              {similar.map((c) => (
                <button key={c.id} className="mini" onClick={() => onOpen?.(c)}>
                  <CarPhoto car={c} />
                  <b>{money(c.price)}</b>
                  <span>
                    {c.year} {modelName(c.model)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SaveButton({ car, user }) {
  const liked = useLiked(car.id);
  return (
    <button className={`btn ${liked ? "btn-dark" : "btn-red"}`} onClick={() => toggleLike(user, car)}>
      {liked ? "♥ Saved" : "♡ Save"}
    </button>
  );
}

// ---- animated network background (same idea as nathan-tran2.github.io) -----------------
export function NetworkBg() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let w, h, nodes, raf, visible = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(70, (w * h) / 16000));
      nodes = Array.from({ length: n }, (_, i) => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
        hub: i % 11 === 0, phase: Math.random() * Math.PI * 2,
      }));
    };
    const color = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#D61F26";
    const draw = (t) => {
      ctx.clearRect(0, 0, w, h);
      const c = color();
      for (const n of nodes) {
        if (!reduce) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > w) n.vx *= -1;
          if (n.y < 0 || n.y > h) n.vy *= -1;
        }
      }
      ctx.strokeStyle = c;
      for (let i = 0; i < nodes.length; i++)
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 130) {
            ctx.globalAlpha = (1 - d / 130) * 0.22;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      ctx.fillStyle = c;
      for (const n of nodes) {
        ctx.globalAlpha = n.hub ? 0.9 : 0.45;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.hub ? 4 : 2, 0, Math.PI * 2);
        ctx.fill();
        if (n.hub) {
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(n.x, n.y, 9 + Math.sin(t / 700 + n.phase) * 2, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (visible && !reduce) raf = requestAnimationFrame(draw);
    };
    resize();
    raf = requestAnimationFrame(draw);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !reduce) raf = requestAnimationFrame(draw);
    });
    io.observe(canvas);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} className="network" aria-hidden="true" />;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("rl-theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  return (
    <button className="icon-btn" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle dark mode" title="Toggle dark mode">
      {theme === "light" ? (
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" strokeWidth="1.8" /></svg>
      )}
    </button>
  );
}

export const Empty = ({ children }) => <div className="empty">{children}</div>;
