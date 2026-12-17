# Autoestima

**Used-car prices, by machine learning. Live at https://nathan-tran2.github.io/autoestima/**

Autoestima estimates what a used car is worth, explains why, and shows its value over the next five years. You can also browse 5,000 real listings labeled by how fair their asking price is. *Autoestima* is Spanish for "self-esteem"; here it's *auto* (car) + *estima* (estimate).

It started as the app for our CSC 422 (Automated Learning and Data Analysis) project at NC State, with Alfred Tolstrup and Peter Carter. This version is a static site: the price model, the explanations, the photo recognition and the recommendations all run in your browser. There's no server, and nothing you type or upload leaves your device.

## What it does

- **Value my car.** Pick year, make, model and trim (the menus only show models that existed that year), add mileage, condition and title status, and get an estimate, a likely range, the value from new to five years out, and the details that moved the price (SHAP values).
- **Photo guess.** Upload a photo and SigLIP (ViT-B/16, through transformers.js) guesses the make and model from about 350 car families in our data, plus body style and color. It runs locally: the image model downloads once (~95 MB) and the browser caches it. The text side is precomputed (`public/data/clip_text.bin`), so visitors never download the text model.
- **Shop and Best deals.** 5,000 held-out 2021 Craigslist listings, each priced by the model and labeled Great deal / Good deal / Fair price / Overpriced. Listings with implausible prices are kept out of Best deals.
- **For you.** A content-based feed built from a short style quiz plus what you open, save and value, with older activity fading over three weeks.
- **Sell.** Post a car and see how buyers would rate your price. With no server, your listings stay in your browser.

## The model

The site runs a LightGBM model trained on about 170,000 cleaned Craigslist listings (April–May 2021) to predict log price from make, model, age, mileage, miles per year, condition, title status, fuel, transmission, drive, body type, color, state and cylinders.

The biggest improvement over our report's models was the loss. Craigslist prices include typos and placeholders (a 2013 Volvo listed at $144,832, the same number as its mileage). A **Huber loss on log price** stops a few bad listings from pulling the trees. Compared on the same test cars:

| Test set | Model | R² | RMSE | MAE | Median % error |
|---|---|---|---|---|---|
| App split, 20,957 cars | CatBoost (Autoestima v1) | 0.806 | $6,015 | $3,095 | 15.1% |
| | **LightGBM, Huber (this site)** | **0.837** | **$5,514** | **$2,644** | **12.7%** |
| Report's CatBoost split, ~43k cars | Always guess the median | −0.075 | $14,692 | $9,552 | |
| | Linear regression | 0.690 | $7,892 | $3,893 | |
| | CatBoost (report) | 0.805 | $6,264 | $3,020 | |
| | **LightGBM, Huber** | **0.820** | **$6,024** | **$2,791** | 13.2% |
| Report's XGBoost split, 31,436 cars | XGBoost (report) | 0.845 | $5,411 | $2,844 | |
| | **LightGBM, Huber** | 0.833 | $5,611 | **$2,672** | 12.7% |

It has the lowest average error in every comparison. XGBoost, which trains on dollars instead of log price, keeps a slightly higher R² on its own split.

The likely range uses the model's validation errors at a similar predicted price, so 80% of real prices fall inside it (79.8% on the test set).

### Running the model in the browser

- `model/train.py` trains the model and exports its 486 trees to compact JSON (`public/data/model-*.json`, 13 MB, about 4.6 MB gzipped).
- `src/engine/gbm.js` walks the trees. Its predictions match LightGBM's to within 0.01%.
- `gbm.js` also implements exact TreeSHAP. It matches LightGBM's `pred_contrib` to 1e-5 and takes about 0.4 s per car, run in a Web Worker.

## Limits

- These are 2021 *asking* prices from the used-car shortage, so read estimates as relative values, not today's market price.
- The data has no accident field, so crash history only reaches the estimate through title status and condition.
- Photo guesses are zero-shot and can't see the model year or trim. On 60 Wikimedia photos of the car families (`autoestimaCheckPhotos(60)` in the browser console), the top guess was right 53% of the time, the right model was in the top five 77% of the time, and the make was right 83% of the time. Most misses were a sibling model of the same make (M-Class → GLE, A5 → S5, G37 → G35). Real phone photos will likely do worse. Listing photos show a similar car from Wikimedia Commons, not the car that was for sale.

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
python model/train.py path/to/used_cars_clean_clean.csv path/to/app/backend/data/listings_seed.csv path/to/app/backend/models/app_model_meta.json
python model/export_extras.py path/to/CSC422-project/app/backend
```

## Layout

```
src/engine/   gbm.js (trees + TreeSHAP), estimator.js, features.js, recommend.js, price.worker.js, clip.worker.js
src/lib/      api.js (answers the old API's routes in the browser), store.js (localStorage), photos.js
src/pages/    Home, Shop, Value, Sell, Saved, For you, Quiz, About
public/data/  model, metadata, 5,000 listings, photos, menus, photo-ID labels
model/        training and export scripts
```

## Credits

Team 16, CSC 422, Fall 2026: Alfred Tolstrup (data analysis, XGBoost), Peter Carter (data collection and preprocessing, CatBoost), Nathan Tran (Autoestima app, this site and the LightGBM model).

Data: Craigslist used-car listings collected by Austin Reese (Kaggle, 2021; Zenodo copy doi:10.5281/zenodo.10457828). Libraries: LightGBM, React, Vite, Recharts, transformers.js (SigLIP). Car photos: Wikipedia and Wikimedia Commons contributors.
