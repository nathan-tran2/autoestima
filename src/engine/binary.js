// Decodes model.bin / retention.bin (written by model/binary.py) into the tree format gbm.js uses:
// [{ n: [[feature, threshold | categoryList, left, right, flags]], l: [[value, count]] }]
export function decodeTrees(buffer) {
  const head = new DataView(buffer, 0, 24);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== "AEGB") throw new Error("Not a model file");
  const [trees, nodes, leaves, catBytes] = [8, 12, 16, 20].map((o) => head.getUint32(o, true));
  let off = 24;
  const take = (Type, n) => {
    const a = new Type(buffer, off, n);
    off += n * Type.BYTES_PER_ELEMENT;
    return a;
  };
  const thr = take(Float32Array, nodes);
  const leafVal = take(Float32Array, leaves);
  const leafCnt = take(Float32Array, leaves);
  const left = take(Int16Array, nodes);
  const right = take(Int16Array, nodes);
  const nodesPer = take(Uint16Array, trees);
  const leavesPer = take(Uint16Array, trees);
  const feat = take(Uint8Array, nodes);
  const flags = take(Uint8Array, nodes);
  const cats = take(Uint8Array, catBytes);

  let c = 0;
  const varint = () => {
    let n = 0, shift = 0, b;
    do {
      b = cats[c++];
      n += (b & 0x7f) * 2 ** shift;
      shift += 7;
    } while (b & 0x80);
    return n;
  };
  const out = new Array(trees);
  let ni = 0, li = 0;
  for (let t = 0; t < trees; t++) {
    const n = new Array(nodesPer[t]);
    for (let k = 0; k < n.length; k++, ni++) {
      let threshold = thr[ni];
      if (flags[ni] & 8) {
        const len = varint();
        threshold = new Array(len);
        let prev = 0;
        for (let j = 0; j < len; j++) threshold[j] = prev += varint();
      }
      n[k] = [feat[ni], threshold, left[ni], right[ni], flags[ni] & 7];
    }
    const l = new Array(leavesPer[t]);
    for (let k = 0; k < l.length; k++, li++) l[k] = [leafVal[li], leafCnt[li]];
    out[t] = { n, l };
  }
  return out;
}

// The .bin files are gzipped (about 40% smaller; GitHub Pages doesn't compress binary files).
// Older uncompressed files pass through unchanged.
export async function gunzip(buffer) {
  const head = new Uint8Array(buffer, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

// The .bin files are split into parts (model/binary.py); join them back into one buffer.
export function joinParts(buffers) {
  if (buffers.length === 1) return buffers[0];
  const out = new Uint8Array(buffers.reduce((n, b) => n + b.byteLength, 0));
  let off = 0;
  for (const b of buffers) {
    out.set(new Uint8Array(b), off);
    off += b.byteLength;
  }
  return out.buffer;
}
