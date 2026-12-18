"""Drop catalog listings whose price can't be a real asking price for that car: under 45% of our
estimate, or under $1,000 for a car we put at $3,000+. On Craigslist these are mostly monthly
payments, deposits or "call for price" placeholders ($741 for a 2020 Silverado). train.py applies
the same rule when it writes listings.json; this script applies it to the finished file in place.
  python3 model/clean_listings.py public/data/listings.json"""
import json, sys
from collections import Counter

def implausible(r):
    return r["deal_ratio"] < 0.45 or (r["price"] < 1000 and r["estimate"] >= 3000)

if __name__ == "__main__":
    path = sys.argv[1]
    rows = json.load(open(path))
    keep = [r for r in rows if not implausible(r)]
    print(f"dropped {len(rows) - len(keep)} of {len(rows)}; tiers now {dict(Counter(r['deal_tier'] for r in keep))}")
    json.dump(keep, open(path, "w"), separators=(",", ":"))
