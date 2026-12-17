// Photo -> likely make / model / body style / color, entirely in the browser.
// Zero-shot CLIP (ViT-B/16) through transformers.js: the photo is compared with a text prompt for
// each of ~350 car families from our data. Text embeddings are computed once and cached (or loaded
// from data/clip_text.bin when the site ships them); the image model downloads once (~90 MB) and the
// browser caches it.
import { AutoProcessor, AutoTokenizer, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage, env } from "@huggingface/transformers";

const MODEL = "Xenova/clip-vit-base-patch16";
const SCALE = 100; // CLIP's logit scale
const TYPE_WEIGHT = 0.35;
const TEMPLATES = ["a photo of a {}.", "a photo of my {}."];
env.allowLocalModels = false;
// Load ONNX Runtime's WebAssembly from the CDN instead of shipping the 21 MB file with the site.
env.backends.onnx.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/";

let base = "";
let labelsP, visionP, textEmbP;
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

const labels = () => (labelsP ||= fetch(`${base}data/clip_labels.json`).then((r) => r.json()));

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

// prompts: every family label x templates, then body styles, then colors
function prompts(L) {
  return [
    ...L.labels.flatMap((l) => TEMPLATES.map((t) => t.replace("{}", l.label))),
    ...Object.values(L.types).map((t) => `${t}.`),
    ...L.colors.map((c) => `a photo of a ${c} car.`),
  ];
}

async function textEmbeddings(id) {
  const L = await labels();
  const P = prompts(L);
  const key = `clip-text-v1-${P.length}-${P[0]}-${P[P.length - 1]}`;
  // 1) shipped with the site
  try {
    const r = await fetch(`${base}data/clip_text.bin`);
    if (r.ok) {
      const buf = new Float32Array(await r.arrayBuffer());
      if (buf.length === P.length * 512) return split(L, buf);
    }
  } catch {
    /* not shipped */
  }
  // 2) computed earlier in this browser
  const hit = await kvGet(key);
  if (hit && hit.length === P.length * 512) return split(L, hit);
  // 3) compute now (once)
  const tok = await AutoTokenizer.from_pretrained(MODEL);
  const model = await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: "q8", progress_callback: progressCb(id, "Downloading the text model") });
  const out = new Float32Array(P.length * 512);
  const B = 32;
  for (let i = 0; i < P.length; i += B) {
    const batch = P.slice(i, i + B);
    const { text_embeds } = await model(tok(batch, { padding: true, truncation: true }));
    for (let j = 0; j < batch.length; j++) out.set(norm(Array.from(text_embeds.data.slice(j * 512, (j + 1) * 512))), (i + j) * 512);
    post(id, { stage: "Learning the car names (first time only)", loaded: i + batch.length, total: P.length });
  }
  kvSet(key, out);
  return split(L, out);
}

function split(L, flat) {
  const row = (i) => flat.subarray(i * 512, (i + 1) * 512);
  const nT = TEMPLATES.length;
  const cars = L.labels.map((_, i) => {
    const avg = new Float32Array(512);
    for (let t = 0; t < nT; t++) row(i * nT + t).forEach((x, k) => (avg[k] += x / nT));
    return norm(Array.from(avg));
  });
  let o = L.labels.length * nT;
  const types = Object.keys(L.types).map((_, i) => Array.from(row(o + i)));
  o += types.length;
  const colors = L.colors.map((_, i) => Array.from(row(o + i)));
  return { cars, types, colors };
}

async function vision(id) {
  if (!visionP)
    visionP = Promise.all([
      AutoProcessor.from_pretrained(MODEL),
      CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: "q8", progress_callback: progressCb(id, "Downloading the photo model (first time only)") }),
    ]).catch((e) => {
      visionP = null;
      throw e;
    });
  return visionP;
}

// The photo and its mirror image, scaled so the short side is 448 px.
async function images(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = 448 / Math.min(bmp.width, bmp.height);
  const w = Math.round(bmp.width * Math.min(k, 1)), h = Math.round(bmp.height * Math.min(k, 1));
  const out = [];
  for (const flip of [false, true]) {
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

async function identify(id, file) {
  const [L, text, [proc, model]] = await Promise.all([labels(), textEmbeddings(id), vision(id)]);
  post(id, { stage: "Looking at your car" });
  const imgs = await images(file);
  const { image_embeds } = await model(await proc(imgs));
  const e = new Array(512).fill(0);
  for (let j = 0; j < imgs.length; j++) norm(Array.from(image_embeds.data.slice(j * 512, (j + 1) * 512))).forEach((x, k) => (e[k] += x));
  const img = norm(e);

  const typeKeys = Object.keys(L.types);
  const typeP = softmax(text.types.map((t) => SCALE * dot(t, img)));
  const typeOf = Object.fromEntries(typeKeys.map((k, i) => [k, typeP[i]]));
  const logits = text.cars.map((t, i) => SCALE * dot(t, img) + TYPE_WEIGHT * Math.log((typeOf[L.labels[i].type] ?? 1 / typeKeys.length) + 1e-6));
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
    encoder: "CLIP ViT-B/16 (in your browser)",
    note: "Photo guesses are a starting point. Confirm the make and model, and enter the year yourself.",
  };
}

self.onmessage = async (e) => {
  const { id, type, base: b, payload } = e.data;
  base = b;
  try {
    let out;
    if (type === "status") out = { ready: !!visionP };
    else if (type === "identify") out = await identify(id, payload.file);
    else if (type === "export-text") {
      // used once to build data/clip_text.bin for the site
      const L = await labels();
      await textEmbeddings(id);
      const P = prompts(L);
      out = await kvGet(`clip-text-v1-${P.length}-${P[0]}-${P[P.length - 1]}`);
    } else throw new Error(`unknown request ${type}`);
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
