# One view or two for photos on WebAssembly (planned Dec 22, 2026, before running it)

**Why.** Each photo is embedded twice, once as is and once mirrored, and the two are averaged. The code says this "helps a little", but that was never measured. On WebGPU the second view costs almost nothing. Browsers without WebGPU run `bnb4` on WebAssembly at about 9.6 s per photo on the check's desktop, and the mirror is half of that time.

**How.** In a desktop Chrome on the live site, after the commit that adds this file and a `|single` option to the photo check:

    autoestimaCheckPhotos(60, null, null, ["bnb4", "bnb4|single"])

This uses the same 60 family photos as the earlier checks. Each photo is scored with the shipped prompts and timed.

**Rule, fixed before running.** On WebAssembly, photos use the photo alone, without the mirror image, if it:

- has the right family in the top five on no more than 3 fewer photos than photo plus mirror,
- has the right make on no more than 3 fewer photos, and
- has the right top guess on no more than 4 fewer photos, and
- takes at most 60% of the time per photo.

WebGPU keeps both views either way. The numbers go into the README as they come out.

## Result (Dec 22, 2026)

On the live site in a desktop Chrome, with `bnb4` on WebAssembly, all 60 photos loaded:

| View | Top guess right | Right family in top five | Make right | Time per photo |
|---|---|---|---|---|
| Photo and mirror (shipped) | 33 | 53 | 55 | 8.5 s |
| Photo alone | 33 | 52 | 54 | 4.4 s |

The photo alone passes every part of the rule: top five 1 fewer, make 1 fewer, top guess the same, 51% of the time. So on WebAssembly photos are now embedded alone (`WASM_DEFAULT` in `src/engine/clip.worker.js`). WebGPU keeps both views.
