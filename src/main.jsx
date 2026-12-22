import React, { Suspense, lazy, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { HashRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { ThemeToggle } from "./components/ui";
import { api, exportTextEmbeddings } from "./lib/api";
import { loadLikes } from "./lib/likes";
const About = lazy(() => import("./pages/About"));
const ForYou = lazy(() => import("./pages/ForYou"));
import Home from "./pages/Home"; // the landing page loads with the app
const Quiz = lazy(() => import("./pages/Quiz"));
const Saved = lazy(() => import("./pages/Saved"));
const Sell = lazy(() => import("./pages/Sell"));
const Seller = lazy(() => import("./pages/Seller"));
const Shop = lazy(() => import("./pages/Shop"));
const Value = lazy(() => import("./pages/Value"));
const Compare = lazy(() => import("./pages/Compare"));
import "./styles.css";

// offline support and instant repeat visits (sw.js is generated at build time, see sw-plugin.js)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

// maintainer tools, run from the browser console
window.autoestimaExportText = (templates = null) => exportTextEmbeddings((p) => console.log(p), templates);
// variants: [{ name, templates: ["this is a photo of a {}."], type_weight: 0.35 }] to compare prompts or weights on the same photos
window.autoestimaPhotoRef = (specs = ["bnb4"]) => api("/identify/ref", { method: "POST", body: { specs } });
window.autoestimaCheckPhotos = (n = 40, cases = null, variants = null, dtypes = null) => api("/identify/check", { method: "POST", body: { n, cases, variants, dtypes }, onProgress: (p) => console.log(p) });

const LINKS = [
  ["/", "For you"],
  ["/shop", "2021 listings"],
  ["/deals", "2021 deals"],
  ["/value", "Value my car"],
  ["/compare", "Compare"],
  ["/sell", "Selling tools"],
  ["/saved", "Saved"],
];

function Logo() {
  return (
    <span className="logo-word">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
        <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M9.5 22.5 L16 9 L22.5 22.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M12.6 16.8 Q16 14.6 19.4 16.8" fill="none" stroke="currentColor" strokeWidth="1.1" />
      </svg>
      AUTOESTIMA
    </span>
  );
}

function Nav({ user }) {
  const [open, setOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [loc.pathname]);
  useEffect(() => {
    const f = () => setSolid(window.scrollY > 8);
    f();
    window.addEventListener("scroll", f);
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header className={`nav ${solid ? "solid" : ""} ${open ? "open" : ""} ${loc.pathname === "/" ? "over" : ""}`}>
      <Link to="/" className="logo" aria-label="Autoestima home">
        <Logo />
      </Link>
      <nav className="nav-links">
        {LINKS.map(([to, l]) => (
          <NavLink key={to} to={to} end={to === "/"}>
            {l}
          </NavLink>
        ))}
        {/* under 370px wide the header button below is hidden, so the quiz lives in the menu */}
        <NavLink to="/quiz" className="nav-quiz">
          Pick your style
        </NavLink>
      </nav>
      <div className="nav-right">
        <ThemeToggle />
        <Link to="/quiz" className="btn btn-red btn-sm nav-quiz-btn">
          Pick your style
        </Link>
        <button className="icon-btn burger" onClick={() => setOpen(!open)} aria-label="Menu">
          ☰
        </button>
      </div>
    </header>
  );
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function App() {
  const user = null; // no accounts: everything a visitor does stays in their browser
  useEffect(() => {
    loadLikes(user);
  }, []);
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ScrollTop />
      {/* a plain #main href would be read as a route by HashRouter, so focus <main> directly */}
      <a className="skip" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        Skip to content
      </a>
      <Nav user={user} />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<div className="page page-loading"><p className="muted">Loading…</p></div>}>
        <Routes>
          <Route path="/" element={<Home user={user} />} />
          <Route path="/value" element={<Value user={user} />} />
          <Route path="/shop" element={<Shop user={user} />} />
          <Route path="/browse" element={<Shop user={user} />} />
          <Route path="/deals" element={<Shop user={user} mode="deals" key="deals" />} />
          <Route path="/for-you" element={<ForYou user={user} />} />
          <Route path="/quiz" element={<Quiz user={user} />} />
          <Route path="/sell" element={<Sell user={user} />} />
          <Route path="/saved" element={<Saved user={user} />} />
          <Route path="/garage" element={<Saved user={user} />} />
          <Route path="/seller/:id" element={<Seller user={user} />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<div className="page"><h1 className="display">Not found<span className="dot">.</span></h1><Link to="/">Go home</Link></div>} />
        </Routes>
        </Suspense>
      </main>
      <footer className="footer-x">
        <div className="footer-top">
          <div className="footer-brand">
            <Logo />
            <p><i>Autoestima</i> is Spanish for "self-esteem." Here it's <i>auto</i> (car) + <i>estima</i> (estimate): know what a used car is worth, today and five years from now.</p>
          </div>
          <div>
            <p className="foot-h">2021 listings</p>
            <Link to="/shop">All listings</Link>
            <Link to="/deals">Best deals</Link>
            <Link to="/shop?type=SUV">SUVs</Link>
            <Link to="/shop?type=truck">Trucks</Link>
          </div>
          <div>
            <p className="foot-h">Tools</p>
            <Link to="/value">Value my car</Link>
            <Link to="/compare">Compare cars</Link>
            <Link to="/sell">Sell a car</Link>
            <Link to="/quiz">Pick your style</Link>
            <Link to="/saved">Saved</Link>
          </div>
          <div>
            <p className="foot-h">About</p>
            <Link to="/about">How it works</Link>
            <a href="https://github.com/nathan-tran2/autoestima" target="_blank" rel="noreferrer">Code on GitHub</a>
            <span>CSC 422 · Team 16</span>
            <span>Alfred Tolstrup, Nathan Tran, Peter Carter</span>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Autoestima · NC State class project</span>
          <span>Car photos and video: Wikipedia / Wikimedia Commons contributors</span>
        </div>
      </footer>
    </HashRouter>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
