// Převede referenční masky obličejů (GLB, každá maska = jeden uzel, pohled
// zepředu po +Z, jednotky metry) na výškové mapy a najde na nich body obličeje.
//
//   node tools/face/01_heightmaps.mjs <výstupní složka> <ladicí složka> soubor.glb[:předpona] …
//
// Výstup: face_masks.bin (uint16 výšky v 0,01 mm, mapy za sebou) a
// face_masks.json (pro každou masku: jméno, mřížka, body v mm).
import fs from 'fs';
import path from 'path';

import { N, rasterize, blur, landmarks } from './heightmap-lib.mjs';
const [outDir, dbgDir, ...inputs] = process.argv.slice(2);

function readGlb(file) {
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const binStart = 20 + jl + 8;
  const view = (acc) => {
    const a = j.accessors[acc], bv = j.bufferViews[a.bufferView];
    const off = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const comps = { SCALAR: 1, VEC3: 3 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
    const out = new T(a.count * comps);
    const stride = bv.byteStride ?? comps * T.BYTES_PER_ELEMENT;
    for (let i = 0; i < a.count; i++) for (let c = 0; c < comps; c++) {
      const o = off + i * stride + c * T.BYTES_PER_ELEMENT;
      out[i * comps + c] = T === Float32Array ? b.readFloatLE(o) : T === Uint32Array ? b.readUInt32LE(o) : b.readUInt16LE(o);
    }
    return out;
  };
  return j.meshes.map((m) => ({ name: m.name, prims: m.primitives.map((p) => ({ pos: view(p.attributes.POSITION), idx: view(p.indices) })) }));
}

function writeDebug(file, H, L) {
  const img = Buffer.alloc(N * N * 3);
  let lo = Infinity, hi = -Infinity;
  for (const v of H) if (!Number.isNaN(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (N - 1 - y) * N + x, v = H[y * N + x];
    // Stínování podle sklonu (světlo zleva shora).
    const gx = H[y * N + Math.min(N - 1, x + 1)] - H[y * N + Math.max(0, x - 1)], gy = H[Math.min(N - 1, y + 1) * N + x] - H[Math.max(0, y - 1) * N + x];
    const sh = Number.isNaN(v) ? 30 : Math.max(0, Math.min(255, 150 + 60 * (-gx * 0.7 + gy * 0.7) + 60 * (v - lo) / (hi - lo)));
    img[3 * k] = img[3 * k + 1] = img[3 * k + 2] = sh;
  }
  const dot = (p, c) => { if (!p) return; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = Math.round(p[0]) + dx, y = N - 1 - (Math.round(p[1]) + dy); if (x >= 0 && y >= 0 && x < N && y < N) img.set(c, 3 * (y * N + x)); } };
  for (const g of L.groove) dot(g, [40, 160, 255]);
  for (const [k, p] of Object.entries(L)) if (k !== 'groove') dot(p, [255, 40, 40]);
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), img]));
}

const masks = [], chunks = [];
for (const arg of inputs) {
  const [file, prefix = path.basename(arg, '.glb')] = arg.split(':');
  for (const mesh of readGlb(file)) {
    if (!/^\d\d-/.test(mesh.name)) continue; // podložka „Tabule“
    const { H, x0, y0, st } = rasterize(mesh);
    const Hs = blur(H, 0.8 / st);
    const L = landmarks(Hs, st);
    const name = `${prefix}/${mesh.name}`;
    writeDebug(path.join(dbgDir, `${prefix}-${mesh.name}.ppm`), H, L);
    const toMm = (p) => [+(x0 + p[0] * st).toFixed(2), +(y0 + p[1] * st).toFixed(2)];
    const lm = Object.fromEntries(Object.entries(L).map(([k, p]) => [k, k === 'groove' ? p.map(toMm) : toMm(p)]));
    const q = new Uint16Array(N * N);
    for (let i = 0; i < N * N; i++) q[i] = Number.isNaN(H[i]) ? 0 : Math.max(1, Math.round(H[i] * 100));
    masks.push({ name, n: N, x0: +x0.toFixed(3), y0: +y0.toFixed(3), step: +st.toFixed(5), offset: chunks.length * N * N * 2, lm });
    chunks.push(Buffer.from(q.buffer));
    console.log(name, 'prn', lm.prn, 'st', lm.st, 'ch', lm.chL, lm.chR, 'al', lm.alL, lm.alR, 'eye', lm.eyeL, lm.eyeR);
  }
}
fs.writeFileSync(path.join(outDir, 'face_masks.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(outDir, 'face_masks.json'), JSON.stringify({ unit: 'výška v 0,01 mm, souřadnice v mm', masks }, null, 1));
