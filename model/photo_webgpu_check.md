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

## Result (Dec 22, 2026)

On the live site in a desktop Chrome with WebGPU (an adapter with 16-bit shaders), all 60 photos loaded:

| Build | Size | Top guess right | Right family in top five | Make right | Time per photo |
|---|---|---|---|---|---|
| `bnb4` on WebAssembly (shipped) | 57.5 MB | 33 | 53 | 55 | 9.6 s |
| `webgpu:q4f16` | 54.6 MB | 32 | 51 | 56 | 0.61 s |
| `webgpu:bnb4` | 57.5 MB | 1 | 1 | 1 | 9.3 s |
| `webgpu:q4` | 63.3 MB | 32 | 51 | 56 | 0.57 s |

`webgpu:q4f16` and `webgpu:q4` pass every part of the rule: top five 2 fewer, make 1 more, top guess 1 fewer, about 16 times faster. `webgpu:bnb4` ran without an error but returned nonsense, so it's out. By the rule, the site uses `webgpu:q4f16` (the smallest) where the adapter has 16-bit shaders, `webgpu:q4` where it has WebGPU without them, and `bnb4` on WebAssembly everywhere else.

Because a build can fail silently, as `webgpu:bnb4` did here, a guard was added before switching. The worker embeds a fixed test pattern on WebGPU before the first photo and compares it with the WebAssembly embedding stored in `public/data/clip_ref.json`. The two must agree to a cosine of 0.9 or more, or the visit stays on WebAssembly. Here `webgpu:q4f16` scored 0.972, `webgpu:q4` 0.971 and `webgpu:bnb4` 0.394. Any WebGPU failure or non-finite output also sends the visit back to WebAssembly.
