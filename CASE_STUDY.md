# Autoestima: case study

The short version of the [README](README.md), for someone deciding in five minutes whether this project is worth a closer look. Live at https://nathan-tran2.github.io/autoestima/, with a [50-second demo](docs/demo.mp4).

## What it is

A used-car price estimator that runs entirely in the browser. You enter a car (or paste an ad, a VIN or a photo) and get an estimated dealer asking price, a likely range, whether a given asking price is fair, rough private-sale and trade-in values, and an explanation of what moved the price. It started as a CSC 422 team project at NC State: Peter Carter collected and cleaned the data and built a CatBoost model, Alfred Tolstrup did the data analysis and an XGBoost model, and Nathan Tran built the LightGBM model and the app.

## The hard part

The training data is 157k Craigslist listings from spring 2021, and used-car prices have moved a lot since then, by different amounts for different brands and models. So there are two separate questions: how well does the model fit 2021 prices, and how close is it to what dealers ask today?

## How it works

- **Model:** a LightGBM price model, blended with a second model that predicts how much of its new price a car keeps. That one handles rare models better.
- **Moving 2021 to today:** the Manheim used-car index, plus brand-group and body-type factors fit to Edmunds dealer prices, and smaller corrections for each make and for each model we've priced against dealer ads.
- **No server:** the trees, exact TreeSHAP explanations and a SigLIP photo model (through transformers.js) all run in the browser. GitHub Pages only serves files, and it works offline after the first visit.
- **Same numbers as Python:** tests check the browser against Python on 500 held-out cars (to 0.0001 in log price), including rebuilding 183 of them from their raw listing fields. All 47 tests run before every deploy.

## How it was tested

| Test | Ads | Typical miss | Inside the 80% range |
|---|---|---|---|
| Held-out 2021 listings | 20,301 | 11.8% | 79% |
| Cars.com dealer ads, Dec 18 2026, model frozen first | 138 | 11.8% | 72% |
| Autotrader, Dec 19, plan committed before collecting | 187 | 17.8% | 65% |
| Autotrader, Dec 20, plan committed before collecting, range widened | 145 | 9.1% | 94.5% |
| Autotrader, Dec 20 overnight, plan committed before collecting, range refit on all three | 191 | 16.1% | 72.3% |
| Autotrader, Dec 20 late night, plan committed before collecting, make correction (19.7% and 62% without it) | 105 | 15.8% | 72.4% |
| Autotrader, Dec 20 early morning, plan committed before collecting, make factors refit (12.6% with the earlier ones, 13.2% with none) | 123 | 11.4% | 79.7% |
| Autotrader, Dec 20 morning, plan committed before collecting, 15 models picked from those with a model correction (23.6% without it) | 147 | 13.6% | 83.0% |
| Autotrader, Dec 20 evening, plan committed before collecting, 14 of the most common models with no correction (heavy-duty pickups 28.1%, the rest 13.9%) | 128 | 17.9% | 75% |
| Autotrader, Dec 20 before midnight, plan committed before collecting, 13 models the eighth refit corrected or widened (16.2% before it) | 124 | 14.2% | 91.1% |
| Autotrader, Dec 21, plan and seed committed before collecting, 15 models drawn at random by how common they are | 199 | 8.8% | 91.5% |
| Autotrader, Dec 21, a second random draw, with the narrower range for corrected models | 139 | 11.1% | 80.6% |
| Autotrader, Dec 21, a third random draw, with weighted corrections and a gentler paste step | 257 | 10.5% | 78.6% |
| Autotrader, Dec 21, models with no correction of their own (not pooled) | 70 | 13.1% | 81.4% |
| Autotrader, Dec 21, a fourth random draw | 234 | 8.8% | 82.1% |
| Autotrader, Dec 21, older cars (2008–13 model years, drawn at random), before the age factor its rule added | 66 | 16.7% | 74.2% |
| Autotrader, Dec 21, older cars, second draw (2006–14), with the age factor | 77 | 21.1% | 67.5% |
| Autotrader, Dec 21, 2022–24 cars, newer than any listing the model learned from | 245 | 9.6% | 78.4% |
| Autotrader, Dec 21, the new name-keyed corrections on other model years, as deployed (12.2% and 84.4% once a trim bug was fixed; picked, so not pooled) | 160 | 20.1% | 71.3% |
| Autotrader, Dec 21, 2024–25 cars drawn at random, before the wider range its rule added (80.8% inside with it) | 219 | 11.0% | 66.2% |
| Autotrader, Dec 21, a second 2024–25 draw, with that range (its rule refit it on both tests: 78.1% inside) | 192 | 14.8% | 71.4% |
| Autotrader, Dec 21, 2022–25 cars of models with a newest-years correction (11.5% with the corrections before them; picked, so not pooled) | 286 | 9.5% | 82.9% |
| Autotrader, Dec 21, 2022–25 cars of models with none, with their 2015–21 corrections (8.1% without them, so they now stop at 2021; not pooled) | 169 | 14.1% | 71.0% |
| Autotrader, Dec 21, 2022–23 cars drawn at random, under all of the above | 182 | 8.8% | 81.9% |
| Autotrader, Dec 21, older cars, third draw (2006–14), with the age factor (its rule then narrowed the older-car range: 80.7% inside) | 83 | 17.2% | 85.5% |
| Autotrader, Dec 21, older cars, fourth draw (2006–14), with that narrowed range (65.1% inside with the earlier one; the range was then set on all four older-car tests) | 63 | 29.6% | 52.4% |
| Autotrader, Dec 21, 2015–21 cars, fifth random draw (12.1% without the model corrections) | 244 | 10.4% | 76.6% |
| Autotrader, Dec 21, 2015–21 cars, sixth random draw, after the refit with the fifth's ads (12.0% with the corrections before it, 15.2% with none) | 246 | 11.8% | 78.5% |
| Autotrader, Dec 21, 2020–21 cars drawn at random, before the wider range its rule added for those years (79.5% inside with it) | 215 | 10.5% | 69.3% |
| Autotrader, Dec 21, a second 2020–21 draw, with that range (the corrections helped: 8.9% with none) | 182 | 7.9% | 91.8% |
| Autotrader, Dec 21, older cars, fifth draw (2006–14), with the age factor and the 0.20 range set on the four earlier older-car tests (80.5% inside on all five) | 54 | 14.8% | 79.6% |
| Autotrader, Dec 21, a third 2024–25 draw, before its rule narrowed that range (80.6% inside on all three draws' corrected models after) | 279 | 10.7% | 86.7% |
| Autotrader, Dec 21, a fourth 2024–25 draw, with that narrower range (the third draw's +5% lean didn't come back: −1.1%) | 309 | 10.3% | 82.5% |
| Autotrader, Dec 21, 2015–25 cars drawn at random after the refit with the 28th–33rd tests' ads (9.6% with the corrections before it) | 413 | 9.1% | 78% |
| All twenty-six unpicked fresh tests (each ad counted once, flagged collector cars left out) | 4,787 | 11.2% | — |
| …after pasting 3 of today's ads for the same model | 4,339 | 9.5% | — |

The five Autotrader tests were planned in a file committed to the repo before any ad was collected: models, metros, rules and scoring. Each used models no earlier check had touched. Their results are reported as they came out, including the bad ones.

## What went wrong, and what changed

- **The range was too narrow** for today's market (72% and 65% instead of 80%). Most of the miss is a whole model sitting above or below where we put it. The range was widened using those two spent tests, and the next untouched test held 94.5%. Refit on all three, it held 72.3% on a fourth (90% interval 58–86%). The range is about right on average, but any one set of models can land well off it.
- **Collector and exotic cars** (Ferraris, 911 GT3s and the like) came out about 57% low. A rule frozen before testing now flags them: no deal label and no projection, and the page shows today's real asking prices instead.
- **The paste-today's-ads step** corrects the model-level miss. It cut the typical miss from 18% to 12% and from 17% to 9% on the two tests where the model was most off, and didn't help where the model was already close (9.1% before, 9.8% after).
- **Nissans came out high** on every test (Murano by 7%, Armada by 60%), because the Japanese brand factor was fit mostly on Toyotas and Hondas. Each make now gets its own shrunk correction on top of its group's (Nissan −16%, Audi −14%, Chevrolet +7% and so on when tested; refit afterwards on all five tests). On a fresh fifth test planned around it, the typical miss was 15.8% with it and 19.7% without. It helped a lot where it lowered prices (22% → 13%) and hurt where it raised them, mostly on Ford EcoSports the model already priced far too high. Refit with those ads, a sixth test came in at 11.4% (13.2% with no correction) with 80% of asking prices inside the range.
- **Whole models still sat off** after every brand and make move (EcoSports 30% high, Impalas 20% low). The 134 models the tests have priced now carry their own shrunk correction, the way pasting today's ads does for one car. Leaving one search page out, it cut the miss on those models from 11.7% to 10.6%. On a seventh fresh test of 15 such models, picked from those with a correction, the miss was 13.6% with it against 23.6% without, including at model years never priced. An eighth test then measured the models with no correction yet: 17.9% typical miss and 75% inside the range, but 13.9% and 88% once heavy-duty pickups are set aside. Those trucks (28.1%, 55% inside) scatter twice as much as other models within one search, so each model's range was widened by its own measured spread, and the eighth test's models got corrections too. A ninth test with rules written first checked both: the corrections stayed (15.9% → 12.2% on the ads they apply to), but the spread overshot (90% inside against an 80% target, 77% without it), so it came out. Once a model's middle is right, the plain range was enough, which is the kind of thing only a fresh test shows. A tenth test then drew 15 models at random by how common they are: 8.8% typical miss and 92% inside the range, which joins the pooled number. Those ranges were wider than they needed to be for models we'd already corrected, so they were narrowed, and an eleventh random draw checked it: 81% inside (the old range would have held 86%), 11.1% typical miss. Last, pasting a few of today's ads had stopped helping once the corrections made the estimate close, so the paste step now moves only part of the way toward them (39% with 3 ads, more with more). A twelfth random draw checked that with a rule written first: 9.5% after pasting 3 ads against 11.2% going all the way and 10.4% not pasting. Pooled over ten unpicked tests: 1,718 ads, 11.5%. Not every idea survived its test: a pasted range scaled to each car's own range held 82.6% on the fourteenth test against 78.1% for the fixed one, so by the rule written beforehand it came back out. Every one of those tests priced 2015–2021 cars, so a fifteenth drew 2008–2013 ones: 16.7% typical miss, with our estimates about 12% under the asks, more than for newer cars. By its planned rule, model years before 2015 got a 13% age factor, fit on those 66 ads. A sixteenth test of 77 more older-car ads checked it: without it our estimates ran 16% under the asks, with it 4%, so it stayed (refit to 14.4% on both tests). But only 67.5% of those asks landed inside the range, so older cars now get a wider one. Their typical miss, 17–21%, is about double the newer cars': a 2009 car's price depends on how it was kept, which a listing barely shows. The other end held up: a seventeenth test of 2022–24 cars, newer than anything the model learned from, missed by 9.6%, as well as the newer random draws, so nothing changed for them. Nameplates new since 2019 were another story: the model has never seen a Ford Maverick and priced 2022–23 ones 53% high, and the new Trailblazer, which it confuses with the old SUV, 32% high. Those misses were consistent per model, so the site now gives such models their own corrections, keyed by name. A nineteenth test checked them on model years they weren't fit on and found the site applying only a few: when a trim was given ("Trailblazer LT"), it was joined to the name before the lookup, so the key missed. With that fixed (the corrections unchanged), the same 160 ads missed by 12.2% against 19.1% before the corrections, with 84% inside the range. Not all of it: 2024–25 Mavericks still came out 19% high and CX-50s 24% high. A twentieth test then drew 2024–25 cars at random, the newest yet: 11.0% typical miss and no real lean, but only 66% of the asks inside the range, so by its rule those years now get a wider one (80.8% inside on the same ads). A second draw of 2024–25 cars held only 71% with it and missed by 14.8%: new designs since 2021, like the current Tundra, Civic and Pathfinder, sit well off where a correction fit on older years puts them. The range was refit on both draws, and the newest cars are where the 2021 listings show their age most. So each model those draws priced got its own correction for its 2022 and newer years, and a twenty-second test of other ads of those models checked them: 9.5% typical miss against 11.5% before, and 7.7% against 13.9% on 2024s. A twenty-third test then priced 2022–25 cars of models with no such correction: their old corrections made them worse (14.1% against 8.1% without), so a correction fit on 2015–21 ads now stops at 2021. A random draw of 2022–23 cars under all of it then missed by 8.8%, with 82% inside the range. A third draw of older cars, 83 ads, checked the age factor out of sample: without it our estimates ran 15% under the asks, with it 2%, so it held. Its range held 85.5% of the asks, and by its rule the older-car range was narrowed to put 80% of those ads inside; on all three older-car tests that narrower range holds only 75%, so the rule, set on one small test, probably went too far. A fourth draw of older cars confirmed it the hard way: its estimates ran 18% over the asks, with whole searches of cheap 2014 Cruzes and C-Classes in Michigan far below us, a 29.6% typical miss, and only 52% inside the narrowed range. Its rule, written first, set the range on all four older-car tests' 289 ads at once instead of the latest one: an extra 20%, which holds 81% of them. Over all four, a 2006–14 car misses by about 20%, against 11–12% for newer ones; a listing says little about how a car that old was kept. Back in the years the site knows best, a fifth random draw of 2015–21 cars, 244 ads, missed by 10.4% with no lean, against 12.1% without the model corrections, so the corrections kept earning their place after three refits; 77% of its asks fell inside the range. Its ads then joined the corrections, and a sixth draw, 246 more ads, checked that refit: 11.8% against 12.0% with the corrections before it, so it stayed, and 15.2% with no corrections at all. Across those draws one gap kept showing: 2020–21 cars, the last years the 2021 listings had, held only about 72% of their asks inside the range. A draw of 2020–21 cars alone, with its rule written first, found 69%, so those years now get a wider range, set on all three draws' 370 ads of them.
- **Smaller fixes QA turned up:**
  - A result could be relabeled as a different car after the form was edited.
  - Mileage was sometimes read from a dollar amount.
  - Miles per year above 50,000 was handled differently from the training data.

## What I'd do next

- **Current data:** training on 2025–26 listings would help more than any modeling change.
- **User testing:** watching 3–5 people use the site would show what's confusing; the checks so far are all automated.
- **Model-level misses:** the EcoSport (57–86% too high) is the kind of miss only current listings or today's ads fix; it's the clearest case for retraining on 2025–26 data.
