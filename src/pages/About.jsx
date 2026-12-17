import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DealTag, Display, Kicker } from "../components/ui";
import { getMeta, money } from "../lib/api";

const PRETTY = {
  manufacturer: "Make", model: "Model", condition: "Condition", fuel: "Fuel", title_status: "Title status",
  transmission: "Transmission", drive: "Drive", type: "Body type", paint_color: "Color", state: "State",
  age: "Age", odometer: "Mileage", miles_per_year: "Miles per year", cylinders: "Cylinders",
};

// Results from our CSC 422 report and from retraining for this site. Same test rows within each block.
const COMPARE = [
  {
    split: "App test set · 20,957 cars (81/9/10 split)",
    rows: [
      ["CatBoost (Autoestima v1)", 0.806, 6015, 3095, "15.1%"],
      ["LightGBM, Huber loss (this site)", 0.837, 5514, 2644, "12.7%", true],
    ],
  },
  {
    split: "Report's CatBoost split · ~43,000 cars (68/12/20)",
    rows: [
      ["Always guess the median price", -0.075, 14692, 9552, "—"],
      ["Linear regression (log price)", 0.69, 7892, 3893, "—"],
      ["CatBoost (report)", 0.805, 6264, 3020, "—"],
      ["LightGBM, Huber loss", 0.82, 6024, 2791, "13.2%", true],
    ],
  },
  {
    split: "Report's XGBoost split · 31,436 cars (70/15/15)",
    rows: [
      ["XGBoost (report)", 0.845, 5411, 2844, "—"],
      ["LightGBM, Huber loss", 0.833, 5611, 2672, "12.7%", true],
    ],
  },
];

export default function About() {
  const [meta, setMeta] = useState(null);
  useEffect(() => {
    getMeta().then(setMeta).catch(() => {});
  }, []);
  const imp = meta ? Object.entries(meta.feature_importance) : [];
  const maxImp = imp.length ? imp[0][1] : 1;

  return (
    <div className="page">
      <Kicker>CSC 422 · Team 16 · NC State</Kicker>
      <Display>How it works</Display>
      <p className="lede">
        Autoestima is the app side of our machine learning class project on used car prices. <i>Autoestima</i> is Spanish for "self-esteem"; here it's <i>auto</i> (car) +{" "}
        <i>estima</i> (estimate). Everything runs in your browser: there's no server, and nothing you type or upload leaves your device.
      </p>
      <div className="how">
        {[
          ["Photo → car", "SigLIP (ViT-B/16) runs in your browser through transformers.js and compares your photo with about 350 car models from our data, plus body styles and colors. You confirm the guess; the year always comes from you, since a photo can't show it."],
          ["Details → value", "A gradient-boosted tree model (LightGBM) trained on about 170,000 Craigslist listings predicts the log of the price from make, model, age, mileage, condition, title status, body type, drive, fuel, color, state and cylinders."],
          ["Why this price", "Exact TreeSHAP values, computed in your browser, show how much each detail moved this car's estimate compared with an average car."],
          ["Likely range", "The range comes from the model's errors on validation cars at a similar price, so 80% of real prices land inside it (79.8% on the test set). Cheap cars get wider ranges because their prices vary more."],
          ["Value over time", "The same model runs at every age from new to five years out, adding your own miles per year. The curve is smoothed so value never goes up with age."],
          ["For you feed", "Your style answers plus every car you open, save and value build a taste profile (makes, body styles, budget, mileage, what matters most). Older activity fades with a 21-day half-life."],
        ].map(([h, p], i) => (
          <div key={h}>
            <span className="step-n">{String(i + 1).padStart(2, "0")}</span>
            <h3>{h}</h3>
            <p>{p}</p>
          </div>
        ))}
      </div>

      <Kicker>Deal labels</Kicker>
      <div className="deal-key">
        {[
          ["A", "10% or more under our estimate"],
          ["B", "3–10% under"],
          ["C", "within about 5% either way"],
          ["F", "5% or more over"],
        ].map(([t, d]) => (
          <div key={t}>
            <DealTag tier={t} size="lg" />
            <span className="muted small">{d}</span>
          </div>
        ))}
      </div>

      <div className="panel">
        <Kicker>The model</Kicker>
        <h3 className="h3">A better model than our report's</h3>
        <p>
          For this site we retrained the price model. The biggest gain came from the loss function: Craigslist prices include typos and placeholder prices (a 2013 Volvo listed at $144,832, the
          same number as its mileage). With the usual squared-error loss, a few of those pull the trees a long way. A Huber loss on log price treats big errors linearly, so bad listings
          matter less. LightGBM also runs fast enough to export to the browser: 486 trees, checked to match Python's predictions to within 0.01%.
        </p>
        <p className="muted small">
          Each block below compares models on the same test cars. Lower MAE and RMSE are better; higher R² is better. The new model has the lowest average error in every comparison. XGBoost,
          which trains on dollars rather than log price, still has a slightly higher R² on its own split.
        </p>
        {COMPARE.map((b) => (
          <div key={b.split} className="cmp">
            <div className="label">{b.split}</div>
            <table className="table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>R²</th>
                  <th>RMSE</th>
                  <th>MAE</th>
                  <th>Median % error</th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map(([name, r2, rmse, mae, med, ours]) => (
                  <tr key={name} className={ours ? "ours" : ""}>
                    <td>{name}</td>
                    <td>{r2.toFixed(3)}</td>
                    <td>{money(rmse)}</td>
                    <td>{money(mae)}</td>
                    <td>{med}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {imp.length > 0 && (
          <>
            <Kicker>What the model leans on (share of split gain)</Kicker>
            <ul className="factors imp">
              {imp.map(([k, v]) => (
                <li key={k}>
                  <span className="f-name">{PRETTY[k] || k}</span>
                  <span className="f-bar plain">
                    <span className="bar up" style={{ width: `${(v / maxImp) * 100}%` }} />
                  </span>
                  <span className="f-val">{v.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="panel">
        <Kicker>Limits</Kicker>
        <ul className="plain-list">
          <li>Prices are 2021 Craigslist <i>asking</i> prices, from the used-car shortage when prices ran high. Read estimates as relative values ("is this listing fair for its age and miles?"), not today's exact market price.</li>
          <li>The data has no accident-history field, so crash history reaches the estimate only through title status and condition.</li>
          <li>Photo guesses are zero-shot: the vision model was never trained on our data, and it can't read the model year, trim or condition. On 60 Wikimedia photos of the cars in our list, its top guess was right 53% of the time, the right model was in its top five 77% of the time, and it named the right make 83% of the time; most misses were a sibling model of the same make (M-Class vs. GLE, A5 vs. S5). Your own photos will likely do a bit worse, so always check the guess.</li>
          <li>The 5,000 listings are real held-out test listings from 2021. Their photos show a similar car from Wikimedia Commons, not the car that was for sale.</li>
          <li>Each model was tested on one random split. A different split or a newer market would change the numbers.</li>
        </ul>
      </div>

      <div className="panel">
        <Kicker>Team & sources</Kicker>
        <p>
          <b>Alfred Tolstrup</b>, <b>Nathan Tran</b> and <b>Peter Carter</b>, CSC 422 (Automated Learning and Data Analysis), Fall 2026. Alfred did the first data analysis and built the XGBoost model; Peter found the
          Craigslist data, preprocessed it and trained the CatBoost models; Nathan built Autoestima and this site, including the retrained LightGBM model.
        </p>
        <ul className="plain-list small">
          <li>Data: Craigslist used-car listings, April–May 2021 (A. Reese, Kaggle; Zenodo copy doi:10.5281/zenodo.10457828).</li>
          <li>Models: LightGBM, CatBoost, XGBoost; SHAP (Lundberg & Lee, 2017); SigLIP (Zhai et al., 2023) via transformers.js.</li>
          <li>Photos: Wikipedia and Wikimedia Commons contributors.</li>
        </ul>
        <div className="row gap wrap">
          <Link to="/value" className="btn btn-red">
            Value a car →
          </Link>
          <a className="btn btn-line" href="https://github.com/nathan-tran2/autoestima" target="_blank" rel="noreferrer">
            Code on GitHub
          </a>
        </div>
      </div>
    </div>
  );
}
