import { useState } from "react";
import { Link } from "react-router-dom";
import { CatalogFeed } from "../components/Feeds";
import { Display, Kicker } from "../components/ui";

// "Your shop": every car you listed on this browser.
export default function Seller({ user }) {
  const [total, setTotal] = useState(null);
  return (
    <div className="page wide">
      <Kicker>Your shop</Kicker>
      <Display>Your listings</Display>
      <p className="muted">{total != null && `${total} car${total === 1 ? "" : "s"} listed on this browser`}</p>
      <Link to="/sell" className="btn btn-red">
        + Sell another car
      </Link>
      <CatalogFeed user={user} params={{ seller: "me", sort: "added" }} onTotal={setTotal} empty="No cars listed yet." />
    </div>
  );
}
