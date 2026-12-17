# Autoestima

**Used-car prices, by machine learning. Live at https://nathan-tran2.github.io/autoestima/**

Autoestima estimates what a used car is worth, explains why, and shows its value over the next five years. You can also browse 5,000 real listings labeled by how fair their asking price is. *Autoestima* is Spanish for "self-esteem"; here it's *auto* (car) + *estima* (estimate).

It started as the app for our CSC 422 (Automated Learning and Data Analysis) project at NC State, with Alfred Tolstrup and Peter Carter. This version is a static site: the price model, the explanations, the photo recognition and the recommendations all run in your browser. There's no server, and nothing you type or upload leaves your device.

## What it does

- **Value my car.** Pick year, make, model and trim (the menus only show models that existed that year), add mileage, condition and title status, and get an estimate, a likely range, the price when new and how much of it the car keeps, the value from new to five years out, and the details that moved the price (SHAP values).
- **Paste a listing.** Paste an ad's text ("2016 Honda Civic EX, 85k miles, clean title, $11,500 obo") and the form fills itself, asking price included (`src/lib/parseListing.js`, plain pattern matching in the browser).
- **Compare.** Put two or three cars side by side: value now, likely range, price when new and how much of it each keeps, value in five years, and how much each loses per year, with one chart. Valuations and comparisons can be shared as links, and saved valuations can be compared or re-run with the current model from the Saved page.
- **Asking-price guide.** The asking prices that would rate as a great deal, fair or overpriced for that car, with your asking price marked.
- **Similar listings.** Each valuation shows the closest real listings in the data (same model, nearby year and mileage) with their asking prices and how the model rated them.
- **Exotics and rare cars.** Lamborghini, Ferrari, McLaren, Bentley, Rolls-Royce, Aston Martin, Maserati, Lotus, Bugatti and others are in the menus even though our listings have few or none of them. They're priced from their price when new (or one you type in) and how much of it similar cars keep, with a wider range.
- **Photo guess.** Upload a photo and SigLIP (ViT-B/16, through transformers.js) guesses the make and model from about 400 car families (the ones in our data plus 50 exotics and performance cars), plus body style and color. It runs locally: the image model downloads once (~95 MB) and the browser caches it. The text side is precomputed (`public/data/clip_text.bin`), so visitors never download the text model.
- **Shop and Best deals.** 5,000 held-out 2021 Craigslist listings, each priced by the model and labeled Great deal / Good deal / Fair price / Overpriced. Listings with implausible prices are kept out of Best deals.
- **For you.** A content-based feed built from a short style quiz plus what you open, save and value, with older activity fading over three weeks.
- **Sell.** Post a car and see how buyers would rate your price. With no server, your listings stay in your browser.

## The model

The site runs two LightGBM models trained on about 170,000 cleaned Craigslist listings (April–May 2021):

- **Price model:** log price from make, model, age, mileage, miles per year, condition, title status, fuel, transmission, drive, body type, color, state, cylinders, and the car's **price when new** (plus how many years that price is from the car's model year).
- **Retention model:** log(price / price when new), from the same features. It predicts the share of its new price a car keeps, which carries over to cars we have few or no listings of.

Prices when new are base MSRPs from the [Car Features and MSRP](https://www.kaggle.com/datasets/CooperUnion/cardataset) dataset (Cooper Union, 2001–2017 models; the 1990–2000 rows are placeholders and skipped), matched to 68% of listings by make, model and nearest year (`model/msrp_join.py`). For cars with listings and a new price, the estimate blends the two models; the retention model's share is 0.4 and grows for models with few listings (`w = 0.4 + 0.6 · 37 / (n + 37)`). Cars with a new price but no listings of their model use the retention model alone.

The first big improvement over our report's models was the loss. Craigslist prices include typos and placeholders (a 2013 Volvo listed at $144,832, the same number as its mileage). A **Huber loss on log price** stops a few bad listings from pulling the trees. The second was the new price: a 2017 Acura NSX listed at $122,000 was valued at $31,000 by v2 (it only knew "Acura" and a handful of NSX listings) and at $99,000 now. Compared on the same test cars:

| Test set | Model | R² | RMSE | MAE | Median % error |
|---|---|---|---|---|---|
| App split, 20,957 cars | CatBoost (Autoestima v1) | 0.806 | $6,015 | $3,095 | 15.1% |
| | LightGBM, Huber (v2) | 0.837 | $5,514 | $2,644 | 12.7% |
| | **LightGBM + price when new (v3, this site)** | **0.842** | **$5,422** | **$2,599** | **12.2%** |
| Report's CatBoost split, ~43k cars | Always guess the median | −0.075 | $14,692 | $9,552 | |
| | Linear regression | 0.690 | $7,892 | $3,893 | |
| | CatBoost (report) | 0.805 | $6,264 | $3,020 | |
| | LightGBM, Huber (v2) | 0.820 | $6,024 | $2,791 | 13.2% |
| | **LightGBM + price when new (v3)** | **0.824** | **$5,958** | **$2,717** | **12.5%** |
| Report's XGBoost split, 31,436 cars | XGBoost (report) | 0.845 | $5,411 | $2,844 | |
| | LightGBM, Huber (v2) | 0.833 | $5,611 | $2,672 | 12.7% |
| | **LightGBM + price when new (v3)** | 0.834 | $5,589 | **$2,616** | **12.3%** |

It has the lowest average error in every comparison. XGBoost, which trains on dollars instead of log price, keeps a slightly higher R² on its own split.

**Expensive and never-seen cars.** On app test cars that cost $80k+ new (83 cars), the median error went from 19.1% (v2) to 14.2%, and MAE from $10,964 to $7,771. Weighting the blend toward the retention model for rare models cost a little overall (MAE $2,593 → $2,599) for that gain. To test the exotic path honestly, `model/unseen_makes.py` prices real listings of makes the model never trained on (the team's expanded CSV keeps them under an unknown make): on 1,155 listings of 9 makes (Scion, Saab, Suzuki, Maserati, Hummer, Oldsmobile, Genesis, Bentley, Plymouth), the median error is 25%, ranging from 11% (Genesis) to 41% (Maserati) and worse for old classics. Most of that error is brand: Maseratis lose value faster than the average car with their new price, Hummers slower. So `model/brand_offsets.py` measures each brand's median gap on those listings (plus the 37 Ferrari and 17 Aston Martin listings in the training data, which have no model names), shrunk toward zero for small samples, and the site applies it to cars priced from their new price alone. In a 2-fold check within each brand (gaps measured on half the listings, tested on the other half), the median error drops from 25% to 15%. Supercar makes with no listings (Lamborghini, McLaren, Bugatti) get the Ferrari/Aston Martin average, which is close to zero.

The likely range uses the model's validation errors at a similar predicted price, so 80% of real prices fall inside it (79.5% on the test set). Cars priced by the retention model alone get a wider range: the usual 10th–90th percentile for brands with a measured correction (86% of held-out prices land inside it), and the 5th–95th for makes we have no listings of.

### Running the model in the browser

- `model/train.py` trains both models and packs their trees into a small binary format (`model/binary.py`: float32 thresholds and leaves, int16 child links, delta-encoded category sets): `model.*.bin` (436 trees, split into 3 MB parts) and `retention.*.bin` (359 trees) are 6.4 MB together, 3.8 MB gzipped, down from 15 MB of JSON (5.4 MB gzipped). `src/engine/binary.js` decodes them in about 0.1 s. It also writes the new-price table (`msrp.json`).
- `src/engine/gbm.js` walks the trees and implements exact TreeSHAP (about 0.5 s per car, in a Web Worker). A blend of two models is explained as the same blend of their SHAP values.
- `src/engine/msrp.js` ports the new-price matching from `model/msrp_join.py`.
- `npm test` checks the browser engine against Python on 500 test cars (both models, the blend, SHAP sums) and 1,511 new-price matches, plus a few end-to-end cases (a Lamborghini, the NSX, a car with no data), and unit tests for deal labels, row building, value smoothing, the For you feed and the listing parser (27 tests). They run before every deploy.

## Limits

- These are 2021 *asking* prices from the used-car shortage. Valuations of your own car are moved to today's market with the [Manheim Used Vehicle Value Index](https://www.coxautoinc.com/insights/manheim-used-vehicle-value-index-november-2026-trends/) (`public/data/market.json`): 211.7 in April 2021 on the current, 2023-rebased series, about 221.5 in May 2021 from the published +4.65% April-to-May change, and 207.0 in November 2026, so a factor of 0.956. It's a wholesale index across all used cars, so it can't capture how one model's market moved; update `market.json` monthly to keep it current. The 5,000 catalog listings keep their 2021 prices and ratings.
- The data has no accident field, so crash history only reaches the estimate through title status and condition.
- Rare and exotic estimates are rough (see above). Some collectible exotics hold or gain value, which a model trained on ordinary depreciation can't know, and base MSRPs leave out options.
- Photo guesses are zero-shot and can't see the model year or trim. On 60 Wikimedia photos of the car families (`autoestimaCheckPhotos(60)` in the browser console), the top guess was right 53% of the time, the right model was in the top five 77% of the time, and the make was right 83% of the time. Most misses were a sibling model of the same make (M-Class → GLE, A5 → S5, G37 → G35). For the 50 exotic and performance labels (`autoestimaCheckPhotos(0, cases)` with one Wikimedia photo each, 49 loaded): top guess 67%, top five 88%, make 92%; misses were mostly siblings (Aston Martins read as a DB9, Lotus Elise vs. Exige). Real phone photos will likely do worse. Listing photos show a similar car from Wikimedia Commons, not the car that was for sale.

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
python model/unseen_makes.py path/to/used_cars_expanded_clean.csv path/to/msrp.csv
python model/brand_offsets.py path/to/used_cars_clean_clean.csv path/to/used_cars_expanded_clean.csv path/to/msrp.csv
python model/fixtures.py path/to/used_cars_clean_clean.csv path/to/msrp.csv
npm test
```

## Layout

```
src/engine/   gbm.js (trees + TreeSHAP), estimator.js, features.js, msrp.js, recommend.js, price.worker.js, clip.worker.js
src/lib/      api.js (answers the old API's routes in the browser), store.js (localStorage), photos.js
src/pages/    Home, Shop, Value, Sell, Saved, For you, Quiz, About
public/data/  model, metadata, 5,000 listings, photos, menus, photo-ID labels
model/        training and export scripts
test/         engine tests (node --test) and their fixtures
```

## Credits

Team 16, CSC 422, Fall 2026: Alfred Tolstrup (data analysis, XGBoost), Peter Carter (data collection and preprocessing, CatBoost), Nathan Tran (Autoestima app, this site and the LightGBM model).

Data: Craigslist used-car listings collected by Austin Reese (Kaggle, 2021; Zenodo copy doi:10.5281/zenodo.10457828). Prices when new: Car Features and MSRP (Cooper Union, Kaggle). Libraries: LightGBM, React, Vite, Recharts, transformers.js (SigLIP). Car photos: Wikipedia and Wikimedia Commons contributors.
