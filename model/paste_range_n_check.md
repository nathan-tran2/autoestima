# The pasted range by how many ads were pasted: plan (Dec 22, 2026, written before the check that decides it)

## Why

After you paste today's ads on the Value page, the site shows a likely range around the ads-based number. That range (`market.paste.q10` / `q90`, about −19% to +19%) was set from pasting 3 ads, on the tenth to twelfth fresh tests. The box invites pasting a whole results page, though, which is often 10 or more ads, and the ads-based number gets better with more of them (on the stored per-ad results, pasting every other ad on a page missed by 7.8% against 8.3% for the next 3). One range for every count is then too wide for a full page and maybe too narrow for 3. A quick look on stored results, where the estimates already include corrections fit on those same ads, had the fixed range holding about 75% with 3 to 5 ads pasted and 85% with 10 or more.

## The change

Two ranges, by the number of usable pasted ads: one for 3 to 5 ads and one for 6 or more (2 ads still get no range). Stored as `market.paste.by_n`; `pastedRange` in `src/lib/paste.js` picks by count, falling back to the fixed range.

## The check

`node model/fresh_pooled.mjs --paste-band-n`: the 32 unpicked fresh tests' ads, each priced as the site stood when its test ran (so no estimate had seen its own ads), flagged collector cars out, on search pages with 4 or more ads. Each ad is the car being valued and is pulled n / (n + n0) of the way toward the median ratio of the pasted ads (n0 = `market.paste.n0`, ads asking under 0.4 or over 2.5 times our price left out, as on the site):

- **3 to 5 ads:** the next 3 ads on its page (as the tests simulate pasting).
- **6 or more:** the next 6 ads on its page, on pages with 7 or more ads. A range set at 6 is a little wide for 10 or more, which errs the safe way.

Each range is the 10th and 90th percentiles of log(ask / pasted value), and is checked by leaving each test out of its own range.

## Rule

The two ranges go on the site only if all hold:

1. Left out of its own range, each count's range holds between 77% and 83% of asks.
2. The fixed range is off for at least one count: it holds under 77% or over 83% of asks there.
3. The 6-or-more range is at least 10% narrower than the fixed range (otherwise not worth the change).

Otherwise nothing changes, and the result is written here either way.

## Result (Dec 22, 2026): not adopted

`node model/fresh_pooled.mjs --paste-band-n`, each ad priced as the site stood when its test ran:

| Pasted | Ads | 10th–90th percentile left | Inside, each test left out | Inside the fixed range (−19.3% to +19.1%) |
|---|---|---|---|---|
| Next 3 | 6,137 | −20.6% to +18.2% | 79.9% | 79.8% |
| Next 6 | 5,513 | −18.7% to +17.5% | 80.0% | 81.9% |

Rule 2 fails (the fixed range already holds 79.8% and 81.9%, inside 77–83%) and rule 3 fails (a 6-ad range would be only 5.8% narrower), so the pasted range stays as it is. The quick look that prompted this used estimates already corrected with these same ads, which made pasting look better than it is; priced as each test ran, the one range is about right for both counts. That's a useful check in itself: across all 32 unpicked tests, the pasted range holds 80% to 82% of asks.
