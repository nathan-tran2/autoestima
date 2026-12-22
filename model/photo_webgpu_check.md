# Photo recognition on the graphics chip (planned Dec 22, 2026, before running it)

**Why.** The photo model runs in WebAssembly on one CPU thread. GitHub Pages can't send the headers that would allow more threads. On a 20-core desktop that takes 9.4 s per photo with the shipped `bnb4` build (`model/photo_model_size_check.md`), and a phone is slower still. Most current Chrome, Edge and Safari versions, on desktop and on many phones, offer WebGPU. transformers.js can run the same model there.

**How.** In a desktop Chrome on the live site, after the commit that adds this file and lets the photo check take a device:

    autoestimaCheckPhotos(60, null, null, ["bnb4", "webgpu:q4f16", "webgpu:bnb4", "webgpu:q4"])

This uses the same 60 family photos as the size check. Each photo is embedded once per build, scored with the shipped prompts and timed. `bnb4` on WebAssembly is the shipped baseline, run in the same call. A build that won't load or run is reported and is out. Full-precision and `fp16` builds (186 MB and up) aren't candidates, since the point is phones.

**Rule, fixed before running.** When the browser offers WebGPU, the site runs photo recognition with the WebGPU build that, compared with `bnb4` on WebAssembly in the same run:

- has the right family in the top five on no more than 3 fewer photos,
- has the right make on no more than 3 fewer photos,
- has the right top guess on no more than 4 fewer photos, and
- takes at most half the time per photo.

If several builds pass, the site uses the smallest download. An `f16` build is used only where the browser's adapter supports 16-bit shaders. Browsers without WebGPU, and any where the WebGPU build fails to load, keep `bnb4` on WebAssembly. If no build passes, nothing changes. The numbers go into the README either way, as they come out.
