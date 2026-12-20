# Autoestima

**Used-car prices, by machine learning. Live at https://nathan-tran2.github.io/autoestima/**

Autoestima estimates what a used car is worth, explains why, and shows its value over the next five years. You can also browse 4,810 real listings labeled by how fair their asking price is. *Autoestima* is Spanish for "self-esteem"; here it's *auto* (car) + *estima* (estimate).

It started as the app for our CSC 422 (Automated Learning and Data Analysis) project at NC State, with Alfred Tolstrup and Peter Carter. This version is a static site: the price model, the explanations, the photo recognition and the recommendations all run in your browser. There's no server, and your car details and photos stay on your device. The exceptions go to NHTSA's free public services: a pasted VIN to its decoder, and a valued car's year, make and model to its recall lookup.

## Results at a glance

| Tested on | Cars | Median miss | Observed coverage of the nominal 80% range |
|---|---|---|---|
| Held-out 2021 Craigslist listings (test split, 656 suspected invalid prices screened out; 12.3% median miss with them kept) | 20,301 | 11.8% | 79% |
| Edmunds dealer ads in Dallas, Chicago, Los Angeles and Atlanta, Oct–Dec 2026 (looked at many times while building, and the range widening came from Edmunds data, so not a clean test) | 155 | 8.8% | 91% |
| Cars.com dealer ads, 9 cities, Dec 18 2026 (fresh, model frozen first) | 138 | 11.8% | 72% (80% after a post-hoc widening) |
| **Autotrader dealer ads, 28 metros, Dec 19 2026 (plan committed before collecting; 15 models no earlier check used; the site exactly as deployed, widening included)** | 187 | 17.8% | 65% |
| The same Autotrader ads, each estimate scaled by 3 other ads for the same model, the way the site's "check against today's ads" step does (worked out after the main result) | 177 | 11.6% | — |
| Autotrader ads of sports, collector and exotic cars, flag rule frozen first: the 71 of 145 the rule flags (the app shows a warning and drops deal labels and projections for these) | 71 | 57% | 23% |
| The same Autotrader sample: the 74 of 145 the rule doesn't flag | 74 | 17.5% | 68% |

Median miss is the median of |estimate − asking price| / asking price (computed in log price). Details for each are below. The Dec 19 row is the cleanest test of the site as it stands: on models we'd never checked, the range holds about two-thirds of asking prices, not 80%, and the estimate alone typically misses by 18%, mostly because it runs high or low for a model as a whole. Pasting a few of today's ads for the same model is the fix the site offers, and in that test it cut the miss to 12%.

## What it does

- **Value my car.** Pick year, make, model and trim (the menus only show models that existed that year), add mileage, condition and title status, and get an estimate, a likely range, the price when new and how much of it the car keeps, the value from new to five years out, and the details that moved the price (SHAP values).
- **The answer first.** Every valuation opens with three plain lines: what the car is worth as a dealer asking price, what a given asking price means (with a warning when it's under half the estimate), and what selling it brings privately or as a trade-in. The home page has three one-click examples: a common car with an asking price, two SUVs compared, and a 911 GT3 the app flags.
- **Paste a listing or a VIN.** Paste an ad's text ("2016 Honda Civic EX, 85k miles, clean title, $11,500 obo") and the form fills itself, asking price included (`src/lib/parseListing.js`, plain pattern matching in the browser). If the text has a VIN, NHTSA's free vPIC decoder fills in the exact year, make, model, trim, body, drive, fuel and cylinders (`src/lib/vin.js`).
- **Compare.** Put two or three cars side by side: value now, likely range, price when new and how much of it each keeps, value in five years, and how much each loses per year, with one chart. Valuations and comparisons can be shared as links, and saved valuations can be compared or re-run with the current model from the Saved page.
- **Asking-price guide and deal labels.** Labels come from where a price sits among real prices of similar cars: the percentile of log(price / estimate) in the model's validation errors for that kind of car (`meta.spread`, `dealTier` in `src/engine/features.js`). Under the 10th percentile is a great deal, 25th–75th is typical, over the 90th is overpriced. The likely range is the 10th–90th, so a price inside it is never called a steal or overpriced.
- **What if.** The same car with one detail changed (20,000 more or fewer miles, condition, title), priced again. Shown as model scenarios, next to the SHAP explanation, which describes how the model weighed each detail rather than what changing it would do.
- **Check against today's market.** Paste a few recent ads for the same model, typed one per line or copied straight from a Cars.com or Autotrader results page (`src/lib/splitAds.js` turns the page's one-field-per-line text into one line per ad, ignoring price drops, monthly payments and dealer distances). Each ad is listed as we read it, with a button to leave it out, and skipped lines say why: each is priced by the model with its own year, miles and trim, and the median of asking price / model estimate, applied to your car, gives a second, separate number (`src/components/RecentComps.jsx`). The two are shown side by side, not blended.
- **Today's ads, one click away.** Every valuation links to Cars.com, Autotrader and Edmunds searches for that model year (make, model and year only), and you can paste a few of those ads back to see how far today's asks sit from our estimate (`src/components/RecentComps.jsx`).
- **Cost to own.** What the car loses in value over 1–5 years at your miles (the model's value curve) plus fuel from the EPA rating of the model year (median across trims). Ratings for 2001–2017 come from the same dataset as prices when new (`model/export_mpg.py`); 2018 and the makes that dataset lacks (Jeep, MINI, Ram after it split from Dodge) come from EPA's own vehicles.csv (`model/export_epa_mpg.mjs`), here the copy bundled in the npm package `fueleconomygov` 1.0.0 (published May 2022; its ratings run through the 2018 model year). Where both sources rate the same model and year, city MPG agrees within 1 mpg 92.5% of the time and highway 87.9%. Newer cars use their model's 2018 rating, and the page names the year. Fuel prices are AAA's December 2026 national averages ($3.42 regular, $0.42/kWh public charging), all editable. Insurance, maintenance, repairs and financing aren't included, and the page says so.
- **Buying or selling: the money.** A worksheet that adds fees, sales tax, registration and a loan (payment, interest) to an asking price, or subtracts a loan payoff and selling costs from a sale price. It uses only numbers the user types, since fees, tax and loan terms depend on the state and lender (`src/lib/dealMath.js`, tested). Valuations also print or save as a clean PDF.
- **Safety recalls.** Model-year recall campaigns from NHTSA's free recall API, with a link to check the car's own VIN.
- **Similar listings.** Each valuation shows the closest 2021 listings in the data by model, year, mileage, title, trim and state, with why each matched. Poor matches are left out rather than padded to four.
- **Exotics and rare cars.** Lamborghini, Ferrari, McLaren, Bentley, Rolls-Royce, Aston Martin, Maserati, Lotus, Bugatti and others are in the menus even though our listings have few or none of them. They're priced from their price when new (or one you type in) and how much of it similar cars keep, with a wider range. Exotic supercars, the Porsche 911/Cayman/Boxster, the GT-R and track trims (GT3, ZL1, Z06, Hellcat and the like) are flagged instead: today's ads for them run far above the 2021 data, so the page says the figure isn't reliable, drops the deal labels and projections, and shows what current ads for that model year asked (see the collector check below).
- **Photo guess.** Upload a photo and SigLIP (ViT-B/16, through transformers.js) guesses the make and model from about 400 car families (the ones in our data plus 50 exotics and performance cars), plus body style and color. It runs locally: the image model downloads once (~95 MB) and the browser caches it. The text side is precomputed (`public/data/clip_text.bin`), so visitors never download the text model.
- **Listings and 2021 deals.** 4,810 held-out 2021 Craigslist listings (190 more were dropped because their price was a monthly payment, deposit or placeholder: under 45% of our estimate, or under $1,000 for a $3,000+ car; `model/clean_listings.py`), each priced by the model and labeled Great deal / Good deal / Typical price / High price / Overpriced. They're clearly marked as 2021 ads that aren't for sale. Listings that are still far from our estimate (under 60% or over 180%), lack a mileage or have no model name are kept out of the feeds, the home page and the top of deal sorts. Photos are similar cars from Wikimedia Commons, matched by model and year; `model/clean_photos.py` skips event and classic-show shots, concept cars and photos more than 5 model years off, plus 219 photos (and six whole photo sets) we rejected by eye after looking at every photo the site shows: interiors, engines, badges and lights up close, open hoods, race, police and taxi cars, ambulances, RVs, wrecks, art cars and cars too small to see (`model/photo_reject.txt`), and captions say the ad's real color when the photo's differs. A car you value, save or post gets a photo of its model from the nearest model year we have, within 3 (`model/year_photos.py`; about 2,100 model years across 400 families), shown beside the result and labeled as not your car; a family photo from a far-off generation (a 1969 Charger for a 2015) is replaced, or skipped for the drawn car.
- **For you.** A content-based feed built from a short style quiz plus what you open, save and value, with older activity fading over three weeks.
- **Selling tools.** Price a car before you list it and see how buyers would rate your price. With no server, a practice listing stays in your browser.
- **Works offline.** A service worker (generated at build time by `sw-plugin.js`) caches the app and, once you've used it, the model, so repeat visits start instantly and valuations work without a connection. It can be installed as an app (web manifest and icons in `public/`).

## The model

The site runs two LightGBM models trained on about 170,000 cleaned Craigslist listings (April–May 2021):

- **Price model:** log price from make, model, the model's **family** (first one or two words of its name, so rare trims borrow from common ones), age, mileage, miles per year, condition, title status, fuel, transmission, drive, body type, color, state, cylinders, and the car's **price when new** (plus how many years that price is from the car's model year). Huber loss (alpha 0.2) on log price, 511 leaves, learning rate 0.07, 432 trees.
- **Retention model:** log(price / price when new), from the same features minus the family (it also prices makes it never saw, and does that better without it: 19.9% vs. 23.7% median error with make and model hidden). 127 leaves, 575 trees. It predicts the share of its new price a car keeps, which carries over to cars we have few or no listings of.

Prices when new are base MSRPs from the [Car Features and MSRP](https://www.kaggle.com/datasets/CooperUnion/cardataset) dataset (Cooper Union, 2001–2017 models; the 1990–2000 rows are placeholders and skipped), matched to 68% of listings by make, model and nearest year (`model/msrp_join.py`). For cars with listings and a new price, the estimate blends the two models; the retention model's share is 0.2 (picked on validation data) and grows for models with few listings (`w = 0.2 + 0.8 · 37 / (n + 37)`). Cars with a new price but no listings of their model use the retention model alone.

The first big improvement over our report's models was the loss. Craigslist prices include typos and placeholders (a 2013 Volvo listed at $144,832, the same number as its mileage). A **Huber loss on log price** stops a few bad listings from pulling the trees. The second was the new price: a 2017 Acura NSX listed at $122,000 was valued at $31,000 by v2 (it only knew "Acura" and a handful of NSX listings) and at $98,000 now. Compared on the same test cars:

| Test set | Model | R² | RMSE | MAE | Median % error |
|---|---|---|---|---|---|
| App split, 20,957 cars | CatBoost (Autoestima v1) | 0.806 | $6,015 | $3,095 | 15.1% |
| | LightGBM, Huber (v2) | 0.837 | $5,514 | $2,644 | 12.7% |
| | LightGBM + price when new (v3) | **0.842** | $5,422 | $2,599 | 12.2% |
| | v3 + model families, retuned (v3.1) | **0.842** | $5,428 | **$2,550** | **11.8%** |
| | v3.1 without reposts of test cars in training (v3.2) | 0.831 | $5,619 | $2,702 | 12.5% |
| | **v3.2 without payment-style prices in training (v3.3, this site)** | 0.819 | $5,814 | $2,709 | **12.3%** |
| App test cars that passed the price screen, 20,301 | **v3.3 (this site)** | **0.875** | **$4,816** | **$2,402** | **11.8%** |
| Report's CatBoost split, ~43k cars | Always guess the median | −0.075 | $14,692 | $9,552 | |
| | Linear regression | 0.690 | $7,892 | $3,893 | |
| | CatBoost (report) | 0.805 | $6,264 | $3,020 | |
| | LightGBM, Huber (v2) | 0.820 | $6,024 | $2,791 | 13.2% |
| | LightGBM + price when new (v3) | **0.824** | **$5,958** | $2,717 | 12.5% |
| | **v3.1** | 0.822 | $5,988 | **$2,667** | **12.3%** |
| Report's XGBoost split, 31,436 cars | XGBoost (report) | 0.845 | $5,411 | $2,844 | |
| | LightGBM, Huber (v2) | 0.833 | $5,611 | $2,672 | 12.7% |
| | LightGBM + price when new (v3) | 0.834 | $5,589 | $2,616 | 12.3% |
| | **v3.1** | 0.836 | $5,564 | **$2,565** | **11.9%** |

Within each block, the newest model has the lowest average error. XGBoost, which trains on dollars instead of log price, keeps a slightly higher R² on its own split.

**Expensive and never-seen cars.** On app test cars that cost $80k+ new (83 cars), the median error went from 19.1% (v2) to 14.2% (v3) and 14.7% for v3.2 scored without reposts. Weighting the blend toward the retention model for rare models cost a little overall (MAE $2,593 → $2,599) for that gain. To test the exotic path honestly, `model/unseen_makes.py` prices real listings of makes the model never trained on (the team's expanded CSV keeps them under an unknown make): on 1,155 listings of 9 makes (Scion, Saab, Suzuki, Maserati, Hummer, Oldsmobile, Genesis, Bentley, Plymouth), the median error is 25%, ranging from 10% (Genesis) to 38% (Maserati) and worse for old classics. Most of that error is brand: Maseratis lose value faster than the average car with their new price, Hummers slower. So `model/brand_offsets.py` measures each brand's median gap on those listings (plus the 37 Ferrari and 17 Aston Martin listings in the training data, which have no model names), shrunk toward zero for small samples, and the site applies it to cars priced from their new price alone. In a 2-fold check within each brand (gaps measured on half the listings, tested on the other half), the median error drops from 25% to 14.4%. Supercar makes with no listings (Lamborghini, McLaren, Bugatti) get the Ferrari/Aston Martin average, which is close to zero; with no listings of those makes, there's nothing to check that it carries over, so their estimates stay labeled rough.

**Payment-style prices (v3.3).** Some Craigslist ads list a monthly payment or a deposit as the price ($741 for a 2020 Silverado). `train.py` screens every split with a quick model (out-of-fold for training rows) and drops prices under 45% of the screen's estimate, or under $1,000 when it says $3,000+: 5,038 training, 533 validation and 656 test rows. On the same 20,957 test cars, median error went from 12.5% to 12.3% with MAE flat ($2,709); R² fell (0.831 → 0.819) because the fake prices still in that set sit further from the new estimates. On the 20,301 test cars that passed the screen: R² 0.875, MAE $2,402, median 11.8%. Against today's ads (below), the single-car median miss went from 10.0% to 8.8%. The screen can't tell every payment from a genuinely cheap car: of the 656 test ads it removed, 469 asked under $2,000 for a car it put much higher, but 95 asked $3,000 or more, and some of those (a 2000 Wrangler with 193k miles at $2,995) are probably real. That's why the all-ads score stays in the table.

**Reposts.** Craigslist sellers repost the same car. About 12% of test cars had a training listing with the same make, model, year and exact mileage, and the model scored those far better (7.5% vs. 12.5% median error). Every row above except v3.2 was scored that way, so compare them with each other. Since v3.2, `train.py` drops the 7,633 training rows that repost a validation or test car (mileage over 100) and the 549 validation rows that repost a test car, and counts, menus and defaults come from training rows only, so the v3.2 numbers are on cars that appear in no listing the model trained or was tuned on. A ChatGPT review of the site and repo flagged the risk (and, on a second pass, the validation/test overlap); the overlap check confirmed it.

The likely range uses the model's validation errors for cars at a similar predicted price and of the same kind (15 bands: price fifth × over 15 years old / known new price / no new price), so 80% of real prices fall inside it: 78–82% within nearly every group checked (75% for cars without a clean title) (price, age, listings of the model, new price known or not, title; `meta.calibration`, shown on the About page). Cars priced by the retention model alone get a wider range: the usual 10th–90th percentile for brands with a measured correction (87% of held-out prices land inside the range the site shows), and the 5th–95th for makes we have no listings of.

### Running the model in the browser

- `model/train.py` trains both models and packs their trees into a small binary format (`model/binary.py`: float32 thresholds and leaves, int16 child links, delta-encoded category sets, then gzipped, since GitHub Pages doesn't compress binary files): `model.*.bin` (655 trees, split into 3 MB parts) and `retention.*.bin` (1,005 trees) are 6.9 MB together. The browser unzips them with `DecompressionStream`. `src/engine/binary.js` decodes them in about 0.1 s. It also writes the new-price table (`msrp.json`).
- `src/engine/gbm.js` walks the trees and implements exact TreeSHAP (about 0.5 s per car, in a Web Worker). A blend of two models is explained as the same blend of their SHAP values.
- `src/engine/msrp.js` ports the new-price matching from `model/msrp_join.py`.
- `npm test` checks the browser engine against Python on 500 held-out test cars (both models, the blend, SHAP sums; 148 of them have no new price, and they cover every condition and title status in the data) and 1,511 new-price matches. The 183 of those cars that list every field are also rebuilt from their raw fields by the browser's row builder and must land on Python's features and prediction (within 0.0001 in log price). That's parity for filled-in fields only: when you leave a field blank, the site fills it from the model's typical specs on purpose, which Python's test rows don't do. Miles per year is left blank above 50,000 a year, as in the training data (all 307 such rows). `train.py` capped it instead when it scored the 4,810 listings, so `node model/rescore_listings.mjs --write` re-scored the 6 listings over that line (the biggest change: a 2016 Sierra 2500HD with 305,000 miles, $22,148 to $26,055); it first reproduces the other 4,804 stored estimates (within $4) and all 4,810 deal grades, and stops if it can't. Then a few end-to-end cases (a Lamborghini, the NSX, a car with no data, the collector flag), and unit tests for deal labels, row building, value smoothing, the For you feed, the listing and results-page parsers, and the cost worksheet (47 tests). They run before every deploy.

## Limits

- These are 2021 *asking* prices from the used-car shortage. Valuations of your own car are moved to today's market with the [Manheim Used Vehicle Value Index](https://www.coxautoinc.com/insights/manheim-used-vehicle-value-index-november-2026-trends/) (`public/data/market.json`): 211.7 in April 2021 on the current, 2023-rebased series, about 221.5 in May 2021 from the published +4.65% April-to-May change, and 207.0 in November 2026, so a factor of 0.956. It's a wholesale index across all used cars, so it can't capture how one model's market moved; update `market.json` monthly to keep it current.
- **Present-day check.** Moved by the index alone, our estimates missed Edmunds' average dealer list prices for 59 used model years of 39 popular models (Raleigh, NC pages, viewed Sept–Dec 2026; `model/edmunds_raleigh.csv`) by a median 26.2%, and the misses ran by brand and body type: Toyotas and Hondas about a quarter low, Ford and Chevy trucks close, Teslas high, sedans lower than SUVs and pickups. `node model/present_check.mjs` fits a factor per brand group (Japanese +34%, American +3%, Korean +16%, German +21%, Tesla −16%) and then per body type (cars +8%, SUVs/vans/wagons −2%, pickups −7%), each shrunk toward no change, and writes them to `market.json`. On models held out of the fit, the median miss on those model-year averages drops to 8.4% (that's averages across trims and mileages, not single cars). The benchmark is dealer asks averaged across trims, so estimates are pitched at a typical dealer ad; private sales and trade-ins usually run lower. Makes outside the groups get the index move only.
- **Single-car check.** `node model/listing_check.mjs` prices 155 individual dealer ads from Edmunds pages for Dallas, Chicago, Los Angeles and Atlanta (`model/edmunds_listings.csv`, 12 model years, 128 of the ads from models the factors weren't fit on) from their year, trim, mileage and state, and fits nothing. With the index alone, estimates ran 20.5% low (median), missed by a median 21.7% and caught 43.2% of asking prices in the 80% likely range; with the brand and body-type factors, the lean is +0.7%, the median miss 8.8%, and 82.6% land in the range (on unseen models: -1.5%, 9.5%, 82.8%); with the between-model widening described next, 91%. The 2016 Tacoma is the clear outlier (about 26% high on 6 ads). Ads on one page share a model year and a city, so resampling whole pages gives 90% intervals of 7–11.5% for the median miss and 74–90% for range coverage. Every check uses Edmunds and asking prices: the estimate is a dealer asking price, not a transaction price.
- **A fresh test on another site.** The Edmunds checks were looked at many times while building this, so they now count as development benchmarks. On Dec 18, 2026, with everything frozen, `node model/carscom_check.mjs` priced 138 dealer ads from Cars.com search pages (`model/carscom_listings.csv`) for 17 model years none of the earlier checks used (Pilot, Sienna, Murano, Traverse, Edge, Mazda3, Kona, Sportage, Impreza, Charger, ES 350, X3, Colorado, MDX, Q5, Avalon, Acadia) in Seattle, Denver, Miami, Columbus, Boston, Phoenix, Minneapolis, Charlotte and Houston. Index only: median miss 15.1%, 11.3% low, 57% inside the likely range. With the factors: median miss 11.8%, 6% high. One factor per brand group is too blunt (the Japanese-brand boost that fixed Sienna, Avalon, Mazda3 and ES 350 put the 2018 Pilot about 31% high; the German one did the same to a Miami 2018 Q5). The range was the bigger miss: 72% of the ads inside a range meant to hold 80%. So for cars priced with a group factor the range now adds between-model doubt in quadrature (robust SD 0.123 in log price across held-out models in the Edmunds model-year check, `market.factor_sd`; nothing fit on Cars.com), widening the band around its middle by sqrt(1 + (sd / band sigma)²), and the deal labels and price guide use the same widened spread. With that it held 80% of the Cars.com ads (page-bootstrap 90% interval 65–92%; median miss 9.9–15.7%) and 91% of the Edmunds ones. That was a second look at the test, so it was checked once, not proven; the next item is the clean check, and the home page now quotes it.
- **A second fresh test, planned first.** The range widening was judged on the same Cars.com ads that exposed the problem, so on Dec 19, 2026 the plan for another test went into the repo before any ad was collected (`model/fresh_check.mjs`; one amendment, also committed before pricing anything, moved it from Cars.com, which showed a bot check and had too few ads per model year, to Autotrader with two model years, two metros and 100 miles per model). `node model/fresh_check.mjs` prices 187 Autotrader dealer ads (`model/fresh_listings.csv`; 36 repeats across nearby metros counted once, 4 Atlas Cross Sports left out as another model) for 2017–18 Pathfinder, 2020–21 Telluride, 2019–20 HR-V, 2018–19 CX-9, 2019–20 Ascent, 2019–20 Atlas, 2019–20 Blazer, 2019–20 Ranger, 2018–19 Compass, 2016–17 Enclave, 2018–19 Pacifica, 2018–19 XC60, 2018–19 Expedition, 2019–20 Frontier and 2017–18 QX60 (no 2015–16 Impala was listed nearby) around 28 metros, with nothing fit. Median miss 17.8% (page-bootstrap 90% interval 14.5–21.3%), no overall lean (−0.1%), 65% inside the likely range (54.7–75.5%; 58.8% without the widening). The misses cluster by model: for 2018–19 Compasses the estimate came out 19–28% under the asking prices, for 2017–18 QX60s about 55% over. After seeing that, we checked the site's paste-today's-ads step on the same ads: scaling each estimate by the median of 3 other ads for the same model (as `src/components/RecentComps.jsx` does) cut the median miss from 17.9% to 11.6%. Nothing in the model or the range was changed because of this test.
- **Collector and exotic cars get a flag, not a fake number.** Every test above used everyday cars. A spot check found 2015 Porsche 911s asking $75k–$162k on Cars.com when the model said $44k–$60k. So `node model/collector_check.mjs` priced 179 Cars.com ads (`model/collector_dev.csv`) for sports, exotic and luxury model years: everyday sports cars (Mustang, Challenger, M3, MX-5, most Camaros and Corvettes) had a 14.8% median miss, like the main test; exotics, the 911 and GT-R and track trims came out 55% low. One shared correction didn't fit: across the six exotic models the between-model SD is 0.39 in log price, and leave-one-model-out a shared factor would still leave a 458 Italia 39% low and put a California T (16% low before) 107% high (`market.collector_check.dev.exotic_lomo`), so instead `src/engine/collector.js` flags these cars: the Value page says the figure isn't reliable, shows no deal labels, no range claim and no value-loss projection, and points to today's ads. The rule was written down, then tested on 145 Autotrader ads for other model years (`model/collector_test.csv`): flagged ads 57% low (median miss 57%, 23% in range), not flagged 10% low (median miss 17.5%, 68% in range). Those numbers are for the rule as frozen before the test. Two later changes aren't covered by them: Cayman and Boxster were added because the rule missed them (2015 Caymans 50% low unflagged), not yet checked on fresh ads; and "Turbo S" was dropped from the trim list (it only matched 911s in both samples, and would have flagged a Cayenne Turbo S). Unflagged isn't the same as reliable: 68% of the unflagged ads fell inside the 80% range, and the 2018 MX-5 came out 25% high. The ask snapshot (model year, or trim when 3+ ads) sits in its own box labeled as observed listings, not a valuation, with no median. ChatGPT reviewed the plan before the Autotrader test and suggested the classes, the leave-one-model-out check and abstaining rather than widening the range.
- **Selling it yourself vs. trading it in.** Edmunds' clean-condition values for one trim of 23 of those model years (`model/edmunds_tmv.csv`) put a private sale at a median 88% of dealer retail (82–93%; leave-one-out miss 2.3%) and a trade-in offer at 74% (59–83%; 6.1%). Trade-ins spread more, and run lower on cheaper cars. The Value page shows both next to the dealer-ad estimate, and the Sell page suggests the private figure.
- The data has no accident field, so crash history only reaches the estimate through title status and condition.
- Rare and exotic estimates are rough (see above). Some collectible exotics hold or gain value, which a model trained on ordinary depreciation can't know, and base MSRPs leave out options.
- Photo guesses are zero-shot and can't see the model year or trim. On 60 Wikimedia photos of the car families (`autoestimaCheckPhotos(60)` in the browser console), the top guess was right 57% of the time, the right model was in the top five 85% of the time, and the make was right 90% of the time. Most misses were a sibling model of the same make (M-Class → GLE, A5 → S5, G37 → G35). For the 50 exotic and performance labels (`autoestimaCheckPhotos(0, cases)` with the lead photo of each model's Wikipedia article, 47 loaded): top guess 81%, top five 98%, make 98%; misses were mostly siblings (Aston Martins read as a DB9, Cayman vs. Boxster). The prompt is "this is a photo of a {model} car.": on the same photos it beat "this is a photo of a {model}." (55% / 80% / 87% and 72% / 94% / 96%), and changing the body-style weight made little difference (`autoestimaCheckPhotos(60, null, variants)` compares prompt sets and weights on the same photos). Real phone photos will likely do worse. Listing photos show a similar car from Wikimedia Commons, not the car that was for sale.

## Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
```

Pushing to `main` builds and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

To retrain, use the cleaned data from the team repo (`data/used_cars_clean_clean.csv`):

```bash
pip install lightgbm scikit-learn pandas
python model/train.py path/to/used_cars_clean_clean.csv path/to/app/backend/data/listings_seed.csv path/to/app/backend/models/app_model_meta.json path/to/msrp.csv
python model/export_extras.py path/to/CSC422-project/app/backend
python model/add_listing_families.py path/to/used_cars_clean_clean.csv   # common models the old menus missed (Ram 1500...)
python model/add_new_price_models.py path/to/msrp.csv       # exotic makes and models in the menus
python model/add_photo_labels.py                            # exotic photo-ID labels (then embed them: model/build_text_bin.py)
python model/year_photos.py ../CSC422-project/app/backend    # model-year photos for valued cars (after clean_photos.py)
python model/unseen_makes.py path/to/used_cars_expanded_clean.csv path/to/msrp.csv
python model/brand_offsets.py path/to/used_cars_clean_clean.csv path/to/used_cars_expanded_clean.csv path/to/msrp.csv
python model/fixtures.py path/to/used_cars_clean_clean.csv path/to/msrp.csv
python model/export_mpg.py path/to/msrp.csv   # EPA MPG for the cost-to-own estimate
node model/export_epa_mpg.mjs path/to/vehicles.csv public/data/mpg.json   # EPA's own file: 2018 and Jeep/MINI/Ram
npm test
```

## How a valuation runs

Everything after the page load happens in the browser; GitHub Pages only serves files.

```mermaid
flowchart TD
  A["Year, make, model, trim, miles<br/>(typed, pasted ad, VIN or photo)"] --> B["features.js<br/>build the model row"]
  P["Photo"] --> S["clip.worker.js<br/>SigLIP guesses the model"] --> A
  B --> G
  subgraph W ["price.worker.js (web worker)"]
    G["LightGBM trees (gbm.js)<br/>+ retention model for rare cars"] --> M["2021 to today:<br/>Manheim index × brand group × body"]
    G --> X["exact TreeSHAP<br/>what moved the price"]
  end
  M --> C{"collector.js<br/>exotic, 911, GT-R,<br/>track trim?"}
  C -- no --> R["estimate, likely range,<br/>deal label, 5-year curve"]
  C -- yes --> F["flag: no deal label or projection,<br/>show today's asks instead"]
  R --> U["Value page: In short, gauge,<br/>price guide, cost to own, what if"]
  F --> U
  T["Pasted Cars.com / Autotrader page"] --> Y["splitAds.js + parseListing.js"] --> G
```

## Layout

```
src/engine/   gbm.js (trees + TreeSHAP), estimator.js, features.js, msrp.js, collector.js, recommend.js, price.worker.js, clip.worker.js
src/lib/      api.js (answers the old API's routes in the browser), store.js (localStorage), photos.js, splitAds.js, parseListing.js, dealMath.js
src/pages/    Home, Shop, Value, Sell, Saved, For you, Quiz, About
public/data/  model, metadata, 4,810 listings, photos, menus, photo-ID labels
model/        training and export scripts
test/         engine tests (node --test) and their fixtures
```

## Credits

Team 16, CSC 422, Fall 2026: Alfred Tolstrup (data analysis, XGBoost), Peter Carter (data collection and preprocessing, CatBoost), Nathan Tran (Autoestima app, this site and the LightGBM model).

Data: Craigslist used-car listings collected by Austin Reese (Kaggle, 2021; Zenodo copy doi:10.5281/zenodo.10457828). Prices when new: Car Features and MSRP (Cooper Union, Kaggle). Libraries: LightGBM, React, Vite, Recharts, transformers.js (SigLIP). Car photos: Wikipedia and Wikimedia Commons contributors.
