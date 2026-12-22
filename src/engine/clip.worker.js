// Photo -> likely make / model / body style / color, entirely in the browser.
// Zero-shot SigLIP (ViT-B/16) through transformers.js: the photo is compared with text prompts for
// each of ~350 car families from our data. SigLIP is much better than OpenAI's CLIP at telling car
// models apart (see the accuracy check in the README). The text side is computed ahead of time and shipped as
// data/clip_text.bin, so visitors only download the image model (55-63 MB, cached by the browser).
import { AutoProcessor, AutoTokenizer, RawImage, SiglipTextModel, SiglipVisionModel, env } from "@huggingface/transformers";

const MODEL = "Xenova/siglip-base-patch16-224";
const DIM = 768;
const SCALE = 100; // temperature for turning similarities into probabilities
const TYPE_WEIGHT = 0.35;
// SigLIP was trained on lowercased text with prompts like "this is a photo of ...": capitalized
// prompts ("Honda Civic") make its guesses close to random, so every prompt is lowercased.
// "... a {} car." beat "... a {}." on both photo checks (README): 57% vs 55% top guess on 60 family photos, 81% vs 72% on 47 exotics
const TEMPLATES = ["this is a photo of a {} car."];
const prompt = (t) => t.toLowerCase();
env.allowLocalModels = false;
// Load ONNX Runtime's WebAssembly from the CDN instead of shipping the 21 MB file with the site.
env.backends.onnx.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/";

let base = "";
let labelsP, textEmbP;
// the image model's build: "bnb4" is vision_model_bnb4.onnx (57.5 MB), in place of "q8" (vision_model_quantized.onnx,
// 99.5 MB) since Dec 22, by the planned check in model/photo_model_size_check.md (same top-five and make on the 60
// family photos, 3 fewer top guesses, 1.6x the time per photo). Compare builds with
// autoestimaCheckPhotos(n, null, null, ["q8", "bnb4"]).
const VISION_DTYPE = "bnb4";
// Where the browser offers WebGPU, the model runs on the graphics chip instead: about 16 times faster per photo on
// the check's desktop, with a 4-bit build that has the same results within the planned margins
// (model/photo_webgpu_check.md). q4f16 (54.6 MB) needs 16-bit shaders; q4 (63.3 MB) doesn't. If WebGPU fails to
// load, throws, or returns numbers that aren't finite (the bnb4 build on WebGPU returned nonsense in that check),
// photos go back to bnb4 on WebAssembly for the rest of the visit.
const GPU_BUILDS = [
  ["webgpu:q4f16", true],
  ["webgpu:q4", false],
];
let defaultSpecP = null;
function defaultSpec() {
  return (defaultSpecP ||= (async () => {
    try {
      const adapter = self.navigator?.gpu && (await self.navigator.gpu.requestAdapter());
      if (adapter) for (const [spec, f16] of GPU_BUILDS) if (!f16 || adapter.features.has("shader-f16")) return spec;
    } catch {
      /* no WebGPU here */
    }
    return WASM_DEFAULT;
  })());
}
// On WebAssembly a photo is embedded alone, not with its mirror image: half the time, with the same top guesses
// and one fewer top-five and make on the 60 family photos (model/photo_mirror_check.md). WebGPU keeps both views.
const WASM_DEFAULT = `${VISION_DTYPE}|single`;
const backToWasm = () => (defaultSpecP = Promise.resolve(WASM_DEFAULT));

// A fixed test pattern (solid squares, so every browser draws it the same) whose embedding on WebAssembly is
// stored in data/clip_ref.json. Before the first photo on WebGPU, the pattern is embedded there too; unless the
// two agree (cosine 0.9 or more), photos stay on WebAssembly. Without the file, WebGPU isn't used.
async function refImage() {
  const c = new OffscreenCanvas(448, 448), ctx = c.getContext("2d");
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      ctx.fillStyle = `rgb(${(i * 37 + j * 11) % 256},${(i * 13 + j * 59) % 256},${(i * 71 + j * 23) % 256})`;
      ctx.fillRect(i * 56, j * 56, 56, 56);
    }
  return c.convertToBlob({ type: "image/png" });
}
let gpuOkP = null;
function gpuOk(id, spec) {
  return (gpuOkP ||= (async () => {
    const ref = await fetch(`${base}data/clip_ref.json?v=${__DATA_VERSION__}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!ref?.embedding?.length) return false;
    const e = await embedRaw(id, await refImage(), spec);
    return dot(e, norm(ref.embedding)) >= 0.9;
  })().catch(() => false));
}
const visionP = {};
const post = (id, progress) => self.postMessage({ id, progress });

const norm = (v) => {
  let s = 0;
  for (const x of v) s += x * x;
  s = Math.sqrt(s) || 1;
  return v.map((x) => x / s);
};
const softmax = (a) => {
  const m = Math.max(...a);
  const e = a.map((x) => Math.exp(x - m));
  const s = e.reduce((x, y) => x + y, 0);
  return e.map((x) => x / s);
};
const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

const labels = () => (labelsP ||= fetch(`${base}data/clip_labels.json?v=${__DATA_VERSION__}`).then((r) => r.json()));

function progressCb(id, stage) {
  const files = {};
  return (p) => {
    if (p.status === "progress" && p.total) {
      files[p.file] = [p.loaded, p.total];
      const [l, t] = Object.values(files).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
      post(id, { stage, loaded: l, total: t });
    }
  };
}

// ---- cache for the text side (IndexedDB) -----------------------------------------------------
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("autoestima", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kvGet(k) {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction("kv").objectStore("kv").get(k);
      q.onsuccess = () => res(q.result);
      q.onerror = () => res(undefined);
    });
  } catch {
    return undefined;
  }
}
async function kvSet(k, v) {
  try {
    const db = await idb();
    db.transaction("kv", "readwrite").objectStore("kv").put(v, k);
  } catch {
    /* private mode: just recompute next time */
  }
}

// rows: one averaged vector per car family, then body styles, then colors
const rowCount = (L) => L.labels.length + Object.keys(L.types).length + L.colors.length;

// templates: prompts averaged per car family (maintainer experiments pass others; the shipped file uses TEMPLATES)
async function textEmbeddings(id, fresh = false, templates = TEMPLATES) {
  const L = await labels();
  const n = rowCount(L);
  const custom = templates !== TEMPLATES;
  const key = `siglip-text-v3-${n}-${L.labels[0].label}-${L.labels[L.labels.length - 1].label}${custom ? `-${templates.join("|")}` : ""}`;
  // 1) shipped with the site
  if (!fresh && !custom) try {
    const r = await fetch(`${base}data/clip_text.bin?v=${__DATA_VERSION__}`);
    if (r.ok) {
      const buf = new Float32Array(await r.arrayBuffer());
      if (buf.length === n * DIM) return split(L, buf);
    }
  } catch {
    /* not shipped */
  }
  // 2) computed earlier in this browser
  const hit = fresh ? null : await kvGet(key);
  if (hit && hit.length === n * DIM) return split(L, hit);
  // 3) compute now (once)
  const tok = await AutoTokenizer.from_pretrained(MODEL);
  const model = await SiglipTextModel.from_pretrained(MODEL, { dtype: "q8", progress_callback: progressCb(id, "Downloading the text model") });
  const embed = async (texts) => {
    const { pooler_output } = await model(tok(texts.map(prompt), { padding: "max_length", truncation: true }));
    return texts.map((_, j) => norm(Array.from(pooler_output.data.slice(j * DIM, (j + 1) * DIM))));
  };
  const out = new Float32Array(n * DIM);
  let row = 0;
  for (let i = 0; i < L.labels.length; i++) {
    const vs = await embed(templates.map((t) => t.replace("{}", L.labels[i].label)));
    const avg = new Array(DIM).fill(0);
    vs.forEach((v) => v.forEach((x, k) => (avg[k] += x)));
    out.set(norm(avg), row++ * DIM);
    if (i % 10 === 0) post(id, { stage: "Learning the car names (first time only)", loaded: i, total: L.labels.length });
  }
  for (const v of await embed([...Object.values(L.types).map((t) => `${t.replace("a photo of", "this is a photo of")}.`), ...L.colors.map((c) => `this is a photo of a ${c} car.`)])) out.set(v, row++ * DIM);
  kvSet(key, out);
  return split(L, out);
}

function split(L, flat) {
  const row = (i) => Array.from(flat.subarray(i * DIM, (i + 1) * DIM));
  const nL = L.labels.length, nT = Object.keys(L.types).length;
  return {
    cars: L.labels.map((_, i) => row(i)),
    types: Object.keys(L.types).map((_, i) => row(nL + i)),
    colors: L.colors.map((_, i) => row(nL + nT + i)),
    flat,
  };
}

// spec: a build ("bnb4"), or a device and a build ("webgpu:q4f16") to run on the graphics chip
async function vision(id, spec = VISION_DTYPE) {
  if (!visionP[spec]) {
    const [device, dtype] = spec.includes(":") ? spec.split(":") : ["wasm", spec];
    visionP[spec] = Promise.all([
      AutoProcessor.from_pretrained(MODEL),
      SiglipVisionModel.from_pretrained(MODEL, { dtype, device, progress_callback: progressCb(id, "Downloading the photo model (first time only)") }),
    ]).catch((e) => {
      delete visionP[spec];
      throw e;
    });
  }
  return visionP[spec];
}

// The photo and its mirror image (averaging both helps a little), short side at most 448 px.
async function images(file, mirror = true) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = 448 / Math.min(bmp.width, bmp.height);
  const w = Math.round(bmp.width * Math.min(k, 1)), h = Math.round(bmp.height * Math.min(k, 1));
  const out = [];
  for (const flip of mirror ? [false, true] : [false]) {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext("2d");
    if (flip) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    out.push(RawImage.fromCanvas(c).rgb());
  }
  return out;
}

// photo -> normalized SigLIP embedding (photo and mirror image averaged). dtype: a build or "device:build" to
// force one (the checks); left out, the visitor's default (WebGPU where it works, else bnb4 on WebAssembly).
// spec may end in "|single": the photo alone, without its mirror image (the checks)
async function embedRaw(id, file, spec) {
  const [build, view] = spec.split("|");
  const [proc, model] = await vision(id, build);
  post(id, { stage: "Looking at your car" });
  const imgs = await images(file, view !== "single");
  const { pooler_output } = await model(await proc(imgs));
  const data = pooler_output.data;
  if (!data.every(Number.isFinite)) throw new Error("the photo model returned numbers that aren't finite");
  const e = new Array(DIM).fill(0);
  for (let j = 0; j < imgs.length; j++) norm(Array.from(data.slice(j * DIM, (j + 1) * DIM))).forEach((x, k) => (e[k] += x));
  return norm(e);
}
async function embedImage(id, file, dtype = null) {
  const spec = dtype || (await defaultSpec());
  if (dtype || !spec.startsWith("webgpu")) return embedRaw(id, file, spec);
  try {
    if (!(await gpuOk(id, spec))) throw new Error("WebGPU disagreed with the stored test pattern");
    return await embedRaw(id, file, spec);
  } catch {
    backToWasm();
    return embedRaw(id, file, WASM_DEFAULT);
  }
}

function score(L, text, img, typeWeight = TYPE_WEIGHT) {
  const typeKeys = Object.keys(L.types);
  const typeP = softmax(text.types.map((t) => SCALE * dot(t, img)));
  const typeOf = Object.fromEntries(typeKeys.map((k, i) => [k, typeP[i]]));
  const logits = text.cars.map((t, i) => SCALE * dot(t, img) + typeWeight * Math.log((typeOf[L.labels[i].type] ?? 1 / typeKeys.length) + 1e-6));
  const p = softmax(logits);
  const colorP = softmax(text.colors.map((t) => SCALE * dot(t, img)));
  const makes = {};
  L.labels.forEach((l, i) => (makes[l.manufacturer] = (makes[l.manufacturer] || 0) + p[i]));
  const order = p.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  return {
    models: order.slice(0, 5).map(([x, i]) => ({ manufacturer: L.labels[i].manufacturer, model: L.labels[i].model, family: L.labels[i].family, label: L.labels[i].label, confidence: r3(x) })),
    makes: Object.entries(makes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, x]) => ({ manufacturer: m, confidence: r3(x) })),
    types: typeKeys.map((k, i) => ({ type: k, confidence: r3(typeP[i]) })).sort((a, b) => b.confidence - a.confidence).slice(0, 3),
    colors: L.colors.map((c, i) => ({ paint_color: c, confidence: r3(colorP[i]) })).sort((a, b) => b.confidence - a.confidence).slice(0, 3),
    detection: { found: false },
    encoder: "SigLIP ViT-B/16 (in your browser)",
    note: "Photo guesses are a starting point. Confirm the make and model, and enter the year yourself.",
  };
}

async function identify(id, file) {
  const [L, text] = await Promise.all([labels(), textEmbeddings(id)]);
  return score(L, text, await embedImage(id, file));
}

// Accuracy check: the Wikipedia/Commons photo of each of n car families (spread across the list),
// scored on whether the right family is the top guess or in the top 5. These are clean, well-lit
// photos, so real phone photos will do worse.
// cases: optional [{label, url}] to test specific photos (e.g. exotics) instead of the family photos
// variants: [{ name, templates, type_weight }] to compare prompt sets or the body-style weight on the
// same photos (each photo is embedded once); the default is just the shipped setup.
// dtypes: ["q8", "q4", ...] to compare builds of the image model on the same photos with the shipped prompts
// (each photo embedded once per build, timed); overrides variants.
async function check(id, n, cases = null, variants = null, dtypes = null) {
  let failedRuns = null;
  const L = await labels();
  const photos = await fetch(`${base}data/photos.json?v=${__DATA_VERSION__}`).then((r) => r.json());
  const makeName = (m) => ({ "alfa-romeo": "Alfa Romeo", "aston-martin": "Aston Martin", bmw: "BMW", gmc: "GMC", "harley-davidson": "Harley-Davidson", "land rover": "Land Rover", "mercedes-benz": "Mercedes-Benz", mini: "MINI", ram: "Ram", rover: "Land Rover", "rolls-royce": "Rolls-Royce", mclaren: "McLaren" })[m] || m.replace(/\b\w/g, (c) => c.toUpperCase());
  const withPhoto = L.labels
    .map((l) => ({ l, url: photos.families[`${makeName(l.manufacturer)}|${l.label.slice(makeName(l.manufacturer).length + 1)}`] }))
    .filter((x) => x.url);
  const step = Math.max(1, Math.floor(withPhoto.length / n));
  const pick = cases ? cases.map((c) => ({ l: { label: c.label }, url: c.url })) : withPhoto.filter((_, i) => i % step === 0).slice(0, n);
  const vs = dtypes ? dtypes.map((d) => ({ name: d, dtype: d })) : variants || [{ name: "shipped" }];
  const runs = [];
  for (const v of vs) runs.push({ v, text: await textEmbeddings(id, false, v.templates || TEMPLATES), top1: 0, top5: 0, make1: 0, misses: [], ms: 0 });
  // load every build before timing anything; one that won't load or run here is reported and left out
  for (const r of runs)
    if (r.v.dtype)
      try {
        await vision(id, r.v.dtype.split("|")[0]);
      } catch (e) {
        r.failed = String(e?.message || e).slice(0, 200);
      }
  for (const r of runs.filter((x) => x.failed)) runs.splice(runs.indexOf(r), 1), (failedRuns ||= []).push({ name: r.v.name, failed: r.failed });
  let done = 0;
  for (const { l, url } of pick) {
    try {
      const blob = await fetch(url).then((r) => r.blob());
      const shared = dtypes ? null : await embedImage(id, blob);
      for (const run of runs) {
        let img = shared;
        if (!img) {
          const t0 = performance.now();
          try {
            img = await embedImage(id, blob, run.v.dtype);
          } catch (e) {
            run.errors = (run.errors || 0) + 1;
            continue;
          }
          run.ms += performance.now() - t0;
        }
        const r = score(L, run.text, img, run.v.type_weight ?? TYPE_WEIGHT);
        const names = r.models.map((m) => m.label);
        if (names[0] === l.label) run.top1++;
        else run.misses.push(`${l.label} -> ${names[0]}`);
        if (names.includes(l.label)) run.top5++;
        if (r.models[0]?.manufacturer && l.label.toLowerCase().startsWith(makeName(r.models[0].manufacturer).toLowerCase())) run.make1++;
      }
      done++;
      post(id, { stage: "Checking", loaded: done, total: pick.length });
    } catch {
      /* skip photos that fail to load */
    }
  }
  const out = runs.map((r) => ({ name: r.v.name, photos: done, top1: r.top1, top5: r.top5, make_top1: r.make1, misses: r.misses, ...(dtypes ? { ms_per_photo: Math.round(r.ms / Math.max(done, 1)), errors: r.errors || 0 } : {}) }));
  return variants || dtypes ? [...out, ...(failedRuns || [])] : out[0];
}

self.onmessage = async (e) => {
  const { id, type, base: b, payload } = e.data;
  base = b;
  try {
    let out;
    if (type === "status") out = { ready: !!visionP[(await defaultSpec()).split("|")[0]] };
    else if (type === "identify") out = await identify(id, payload.file);
    else if (type === "check") out = await check(id, payload.n, payload.cases, payload.variants, payload.dtypes);
    else if (type === "ref") out = await Promise.all((payload?.specs || [VISION_DTYPE]).map(async (sp) => ({ spec: sp, embedding: (await embedRaw(id, await refImage(), sp)).map((x) => Math.round(x * 1e5) / 1e5) })));
    else if (type === "export-text") out = (await textEmbeddings(id, true, payload?.templates || TEMPLATES)).flat; // builds data/clip_text.bin from scratch
    else throw new Error(`unknown request ${type}`);
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
