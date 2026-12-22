# Photo model size check (planned Dec 21, 2026, before running it)

**Why.** Before a phone visitor's first photo guess, the browser downloads SigLIP's image model. The site uses the `q8` build (`vision_model_quantized.onnx`, 99.5 MB). On a 9 Mbps phone connection that takes about 90 seconds, and on 1.6 Mbps about 8 minutes. The model's repository (Xenova/siglip-base-patch16-224) also has 4-bit builds: `q4` (63.3 MB) and `bnb4` (57.5 MB). The text side is unchanged either way (precomputed in `public/data/clip_text.bin` with the text model).

**How.** In a desktop Chrome on the live site, after the commit that adds this file and the `dtypes` option to the photo check:

    autoestimaCheckPhotos(60, null, null, ["q8", "q4", "bnb4"])

This is the README's check: the same 60 Wikimedia photos of car families. Each photo is embedded once per build and scored with the shipped prompts and weights. It reports the number of photos where the top guess is right, where the right family is in the top five and where the make is right, plus the time per photo. A build that fails to load or run in the browser is out.

**Rule, fixed before running.** The site switches to the smallest build that, on the photos that loaded:

- has the right family in the top five on no more than 3 fewer photos than `q8`, and
- has the right make on no more than 3 fewer photos than `q8`, and
- has the right top guess on no more than 4 fewer photos than `q8`, and
- takes no more than twice `q8`'s time per photo.

If no build passes, the site keeps `q8`. The numbers go into the README either way, as they come out.
