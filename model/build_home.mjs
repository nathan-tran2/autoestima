// Writes public/data/home.json: the home page's lineup and the static listings that can be its
// hero deals, so the home page doesn't download listings.json. Run after listings.json changes;
// test/logic.test.mjs fails if home.json is out of date.
//   node model/build_home.mjs
import fs from "node:fs";
import { buildHome } from "../src/lib/catalog.js";

const listings = JSON.parse(fs.readFileSync("public/data/listings.json", "utf8"));
const out = buildHome(listings);
fs.writeFileSync("public/data/home.json", JSON.stringify(out));
console.log(`home.json: ${out.lineup.length} body styles, ${out.hero.length} hero candidates, ${fs.statSync("public/data/home.json").size} bytes`);
