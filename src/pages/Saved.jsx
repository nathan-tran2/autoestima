import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { StaticFeed } from "../components/Feeds";
import ValueChart from "../components/ValueChart";
import { Display, Empty, Kicker, Silhouette } from "../components/ui";
import { useModelPhoto } from "../lib/photos";
import { carName, money, myListings } from "../lib/api";
import { useLikedCount } from "../lib/likes";
import { compareQuery, valueQuery } from "../lib/share";
import { deleteValuation, listSaved, listValuations, listViews } from "../lib/store";

export default function Saved({ user }) {
  const [tab, setTab] = useState("saved");
  const [vals, setVals] = useState(null);
  const [saved, setSaved] = useState(null);
  const [viewed, setViewed] = useState(null);
  const [mine, setMine] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [picked, setPicked] = useState([]); // saved valuations ticked for Compare (up to 3)
  const navigate = useNavigate();
  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));
  const remove = (id) => {
    deleteValuation(id);
    setVals((l) => l.filter((v) => v.id !== id));
    setPicked((p) => p.filter((x) => x !== id));
  };
  const likeCount = useLikedCount();

  useEffect(() => {
    listSaved(user).then((l) => setSaved(l.map((x) => x.car).filter(Boolean))).catch(() => setSaved([]));
  }, [user, likeCount]);
  useEffect(() => {
    listValuations(user).then(setVals).catch(() => setVals([]));
    listViews(user)
      .then((l) => {
        const seen = new Set();
        setViewed(l.map((x) => x.car).filter((c) => c && !seen.has(c.id) && seen.add(c.id)));
      })
      .catch(() => setViewed([]));
    setMine(myListings());
  }, [user]);

  const tabs = [
    ["saved", "♥ Saved", saved?.length],
    ["valuations", "Valuations", vals?.length],
    ["viewed", "Recently viewed", viewed?.length],
    ["mine", "My listings", mine?.length],
  ];

  return (
    <div className="page wide">
      <Kicker>Saved on this browser</Kicker>
      <Display>Saved</Display>
      <div className="tabs">
        {tabs.map(([k, l, n]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {l} {n != null && <small>{n}</small>}
          </button>
        ))}
      </div>

      {tab === "saved" && saved && (
        <StaticFeed user={user} items={saved} empty={<>Tap ♥ on any car to save it here. <Link to="/">Start scrolling →</Link></>} />
      )}
      {tab === "viewed" && viewed && <StaticFeed user={user} items={viewed} empty="Cars you open show up here." />}
      {tab === "mine" && mine && (
        <StaticFeed user={user} items={mine} empty={<>You haven't listed a car. <Link to="/sell">Sell one →</Link></>} />
      )}
      {tab === "valuations" && vals && (
        <div className="stack">
          {vals.length === 0 && (
            <Empty>
              No valuations yet. <Link to="/value">Value a car →</Link>
            </Empty>
          )}
          {vals.length >= 2 && (
            <div className="row gap wrap val-compare">
              <span className="muted small">Tick two or three to compare them side by side.</span>
              <button
                className="btn btn-red btn-sm"
                disabled={picked.length < 2}
                onClick={() => navigate(`/compare?${compareQuery(vals.filter((v) => picked.includes(v.id)).map((v) => v.inputs))}`)}
              >
                Compare {picked.length >= 2 ? picked.length : ""} →
              </button>
            </div>
          )}
          {vals.map((v) => (
            <div key={v.id} className={`val-row ${vals.length >= 2 ? "pickable" : ""}`}>
              {vals.length >= 2 && (
                <label className="val-pick" title="Compare">
                  <input type="checkbox" checked={picked.includes(v.id)} onChange={() => togglePick(v.id)} aria-label={`Compare ${carName(v.inputs)}`} />
                </label>
              )}
              <button className="val-head" onClick={() => setExpanded(expanded === v.id ? null : v.id)}>
                {v.photo_url ? (
                  <img className="thumb" src={v.photo_url} alt="" />
                ) : (
                  <ModelThumb car={v.inputs} />
                )}
                <div>
                  <b>{carName(v.inputs)}</b>
                  <div className="muted small">
                    {Number(v.inputs.odometer).toLocaleString()} mi · valued {new Date(v.created_at).toLocaleDateString()}
                    {v.collector && " · collector car, figure not reliable"}
                  </div>
                </div>
                <div className="spacer" />
                <div className="num-lg">{money(v.estimate)}</div>
                <span className="muted">{expanded === v.id ? "▴" : "▾"}</span>
              </button>
              {expanded === v.id && (
                <div className="val-body">
                  {v.curve && <ValueChart curve={v.curve} currentYear={new Date(v.created_at).getFullYear()} />}
                  <div className="row gap wrap">
                    <Link className="btn btn-line btn-sm" to={`/value?${valueQuery(v.inputs)}`}>
                      Value again with today's model
                    </Link>
                    <button className="link small" onClick={() => remove(v.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// a Commons photo of the model (nearest model year) when we have one, else the drawn car
function ModelThumb({ car }) {
  const p = useModelPhoto(car);
  const [failed, setFailed] = useState("");
  return p?.url && failed !== p.url ? (
    <img className="thumb" src={p.url} alt="" loading="lazy" onError={() => setFailed(p.url)} />
  ) : (
    <span className="thumb">
      <Silhouette car={car} />
    </span>
  );
}
