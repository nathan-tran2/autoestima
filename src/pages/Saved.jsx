import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { StaticFeed } from "../components/Feeds";
import ValueChart from "../components/ValueChart";
import { Display, Empty, Kicker, Silhouette } from "../components/ui";
import { carName, money, myListings } from "../lib/api";
import { useLikedCount } from "../lib/likes";
import { listSaved, listValuations, listViews } from "../lib/store";

export default function Saved({ user }) {
  const [tab, setTab] = useState("saved");
  const [vals, setVals] = useState(null);
  const [saved, setSaved] = useState(null);
  const [viewed, setViewed] = useState(null);
  const [mine, setMine] = useState(null);
  const [expanded, setExpanded] = useState(null);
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
          {vals.map((v) => (
            <div key={v.id} className="val-row">
              <button className="val-head" onClick={() => setExpanded(expanded === v.id ? null : v.id)}>
                {v.photo_url ? (
                  <img className="thumb" src={v.photo_url} alt="" />
                ) : (
                  <span className="thumb">
                    <Silhouette car={v.inputs} />
                  </span>
                )}
                <div>
                  <b>{carName(v.inputs)}</b>
                  <div className="muted small">
                    {Number(v.inputs.odometer).toLocaleString()} mi · valued {new Date(v.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className="spacer" />
                <div className="num-lg">{money(v.estimate)}</div>
                <span className="muted">{expanded === v.id ? "▴" : "▾"}</span>
              </button>
              {expanded === v.id && v.curve && <ValueChart curve={v.curve} currentYear={new Date(v.created_at).getFullYear()} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
