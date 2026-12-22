# Pasted ads of your own trim: plan (Dec 22, 2026, written before the check that decides it)

## Why

The trim-correction check (`model/trim_factor_check.md`) failed its rule, but it showed the price model barely tells one trim of a model from another: an F-250 XL work truck lands far over its ads, an F-250 Platinum far under. The paste step on the Value page has the same blind spot. Each pasted ad is priced by the model with its own trim, and the median ratio of ask to that price scales the user's estimate. If a user valuing an XL pastes a results page of Lariats and Platinums, those ads ask well over what the model gives them, and the XL's number goes up, the wrong way.

A quick look on the stored per-ad results (6,702 ads, the site as it stands) on pages with at least 3 ads of the target's trim and 3 of other trims: scaling by 3 ads of the same trim gave a median miss of 6.5% on everyday models and 7.0% on pickups, against 7.7% and 9.9% with 3 ads of other trims, and 7.3% and 8.2% with no pasting. That look was on bigger pages only, so the check below scores what the site would do on every page.

## The change

When the car being valued has a trim and at least 2 of the usable pasted ads share its trim's first word (`trimWord` in `src/engine/estimator.js`: "EX-L" is `exl`, "High Country" is `high`), the other ads start left out, marked "a different trim", the way ads priced far from the model already are. One click puts any of them back. Otherwise nothing changes. Fewer ads mean a smaller pull (n / (n + 5.3)), and with fewer than 3 no pasted range is shown, as now.

## The check

`node model/paste_trim_check.mjs`: the 32 unpicked fresh tests' ads, each once, flagged collector cars out, each priced as the site stands with the trim the ad lists. On every search page with 4 or more ads, each ad with a trim word is the car being valued, and its page's other ads are what gets pasted, two ways:

- **Next 3:** the next 3 ads on the page, as `model/fresh_pooled.mjs` simulates pasting.
- **Whole page:** every other ad on the page, as a copied results page.

Ads asking under 0.4 or over 2.5 times our price for them are left out, as the site does. The value is the estimate times the median ratio raised to n / (n + 5.3).

## Rule

The change goes on the site only if all of these hold:

1. On the valued ads where the filter changes which ads are used, the median miss falls by at least 0.5 points, both with the next 3 and with the whole page.
2. Over all valued ads with a trim, the median miss doesn't rise, both ways.
3. No model-year band (2006–14, 2015–21, 2022–25) gets worse by more than 0.1 points, both ways.

Otherwise nothing changes, and the result is written here either way.
