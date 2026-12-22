# Trim corrections: plan (Dec 22, 2026, written before the check that decides it)

## Why

The price model learned from 2021 Craigslist listings, where a trim is often missing or buried in the model name, so it barely tells one trim of a model from another. The model corrections from dealer ads (`model/model_calibrate.mjs`) move a whole model up or down, which can't fix that. On the stored per-ad results for the 32 unpicked fresh tests (the site as it stands, full trims as the ads list them), some trims lean the same way in test after test:

- Ford F-250 XL: our estimate 28% to 57% over the ask in each of 8 tests; F-350 XL mostly 23% to 46% over.
- Chevrolet Silverado 2500HD High Country: 36% to 48% under in each of 5 tests. F-250 Platinum 11% to 36% under in 5, F-250 Lariat under in all 8.
- Smaller, on base trims of everyday cars: Kia Soul LX 3% to 11% over in 3 tests.

Heavy-duty pickups run from a work-truck trim to a luxury one at twice the price, and we put them all near the middle. A crude version of the fix below on those stored results (fixed shrinkage, each test left out of its own fit) took the pooled median miss from 8.65% to about 8.45%. That look is why this plan exists, so the decision rests on the check below, where each test's ads are priced with corrections fit only on the other tests.

## What it would add

One factor per trim of a model, on top of every other correction (`Estimator.trimFactor`):

- **Key:** make, the model the model correction resolves to (else the model as typed), and the trim's first word, lowercased with hyphens dropped ("EX-L" is `exl`, "High Country" is `high`). Drive and body words (AWD, 4WD, FWD, RWD, 2WD, 4x4, 4x2, sedan, coupe, hatchback, wagon, convertible) get no key. No trim, no factor.
- **Evidence:** a search page (one test, one model, one metro). A key's page lean is the median log(ask / estimate) of its ads on that page, priced as the site stands with the trim the ad lists. Asks under 0.4 or over 2.5 times our estimate are left out of the fit, as in the model corrections.
- **Fit:** the mean of a key's page leans, shrunk by empirical Bayes as the model corrections are: k = tau² / (tau² + s² / pages), with s² the pooled spread of page leans within a key and tau² the spread of key means between keys less the average s² / pages (not below 0). Only keys seen on 2+ pages in 2+ tests get a factor.
- **Range:** unchanged.

## The check

Data: the 32 unpicked fresh tests in `model/fresh_pooled.mjs`, each ad once, flagged collector cars out. Each test is left out in turn: tau, s and every factor are fit on the other 31 tests' ads, then the left-out test's ads are priced with them. All ads count in the scoring, outliers included.

## Rule

The trim corrections go on the site, fit on all 32 tests, only if all four hold:

1. Pooled median miss, leave one test out, falls by at least 0.15 points.
2. On the left-out ads whose key got a factor, the median miss falls by at least 0.5 points.
3. No model-year band (2006–14, 2015–21, 2022–25) gets worse by more than 0.1 points.
4. The share of asks inside the 80% range stays between 78% and 88%.

Otherwise nothing changes on the site, and the result is written here either way.

`node model/trim_calibrate.mjs` prints the check; `--write` stores `market.trim_factors` and the check as `market.trim_factor_check`.

## Result (Dec 22, 2026): not adopted

`node model/trim_calibrate.mjs`, 6,702 ads (6,036 with a trim key), each test left out of its own fit:

| Ads | Median miss before | After | Inside the range before | After |
|---|---|---|---|---|
| All | 8.6% | 8.6% | 83.7% | 85.9% |
| With a trim factor | 8.4% | 8.3% | 83.8% | 87.0% |
| 2006–14 model years | 15.0% | 14.7% | 82.2% | 83.7% |
| 2015–21 | 8.6% | 8.9% | 82.9% | 84.5% |
| 2022–25 | 7.7% | 7.1% | 85.4% | 88.7% |

Rules 1, 2 and 3 fail (only the range rule holds), so the site doesn't use trim corrections. Fit on all 32 tests, 360 keys got a factor, and the big stable ones are the ones above (F-250 XL 0.74, F-350 XL 0.80, Silverado 2500HD High Country 1.43), but the many keys seen on two or three pages move about half way on thin evidence, and on 2015–21 cars that costs more than the big ones gain. The crude look that prompted this used much heavier shrinkage; choosing that now, after seeing this, would be fitting the rule to the result, and there are no new ads to check it on. The estimator keeps the hook (`Estimator.trimFactor`), which does nothing without `market.trim_factors`, so the script can be rerun.

What stays true: on heavy-duty pickups the estimate doesn't tell a work truck from a luxury trim. Their range is already widened for that (the model spread in `model/model_calibrate.mjs`), and pasting a few of today's ads for the same trim is the fix that works.
