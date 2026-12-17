// Převede referenční masky obličejů (GLB, každá maska = jeden uzel, pohled
// zepředu po +Z, jednotky metry) na výškové mapy a najde na nich body obličeje.
//
//   node tools/face/01_heightmaps.mjs <výstupní složka> <ladicí složka> soubor.glb[:předpona] …
//
// Výstup: face_masks.bin (uint16 výšky v 0,01 mm, mapy za sebou) a
// face_masks.json (pro každou masku: jméno, mřížka, body v mm).
import fs from 'fs';
import path from 'path';

const N = 200; // velikost mapy (N × N)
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

/** Výšková mapa: pro každý bod mřížky nejvyšší z (mm) zepředu. */
function rasterize(mesh) {
  let min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  for (const { pos } of mesh.prims) for (let i = 0; i < pos.length; i += 3) {
    min = [Math.min(min[0], pos[i]), Math.min(min[1], pos[i + 1])];
    max = [Math.max(max[0], pos[i]), Math.max(max[1], pos[i + 1])];
  }
  const size = Math.max(max[0] - min[0], max[1] - min[1]) * 1000 + 2, st = size / (N - 1);
  const x0 = ((min[0] + max[0]) / 2) * 1000 - size / 2, y0 = ((min[1] + max[1]) / 2) * 1000 - size / 2;
  const H = new Float32Array(N * N).fill(NaN);
  for (const { pos, idx } of mesh.prims) for (let t = 0; t < idx.length; t += 3) {
    const P = [0, 1, 2].map((k) => { const i = 3 * idx[t + k]; return [(pos[i] * 1000 - x0) / st, (pos[i + 1] * 1000 - y0) / st, pos[i + 2] * 1000]; });
    const [a, b, c] = P;
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-12) continue;
    const ix0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), ix1 = Math.min(N - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const iy0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), iy1 = Math.min(N - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    for (let y = iy0; y <= iy1; y++) for (let x = ix0; x <= ix1; x++) {
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den;
      const l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const z = l1 * a[2] + l2 * b[2] + l3 * c[2], k = y * N + x;
      if (!(H[k] >= z)) H[k] = z;
    }
  }
  // Díry (mezi trojúhelníky) doplnit průměrem sousedů.
  for (let pass = 0; pass < 3; pass++) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const k = y * N + x;
    if (!Number.isNaN(H[k])) continue;
    const nb = [H[k - 1], H[k + 1], H[k - N], H[k + N]].filter((v) => !Number.isNaN(v));
    if (nb.length >= 3) H[k] = nb.reduce((s, v) => s + v, 0) / nb.length;
  }
  return { H, x0, y0, st };
}

function blur(H, sigmaPx) {
  const r = Math.ceil(3 * sigmaPx), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigmaPx * sigmaPx)));
  const pass = (src, dx, dy) => {
    const out = new Float32Array(N * N).fill(NaN);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0, ws = 0;
      for (let i = -r; i <= r; i++) {
        const xx = x + i * dx, yy = y + i * dy;
        if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
        const v = src[yy * N + xx];
        if (Number.isNaN(v)) continue;
        s += v * w[i + r]; ws += w[i + r];
      }
      if (ws > 0 && !Number.isNaN(src[y * N + x])) out[y * N + x] = s / ws;
    }
    return out;
  };
  return pass(pass(H, 1, 0), 0, 1);
}

/** Body obličeje na výškové mapě (v pixelech mapy). */
function landmarks(Hs, st) {
  const at = (x, y) => Hs[Math.round(y) * N + Math.round(x)];
  const mm = (v) => v / st;
  // Špička nosu: nejvyšší bod ve střední části.
  let prn = null;
  for (let y = Math.round(N * 0.25); y < N * 0.75; y++) for (let x = Math.round(N * 0.3); x < N * 0.7; x++) {
    const v = at(x, y);
    if (!Number.isNaN(v) && (!prn || v > prn[2])) prn = [x, y, v];
  }
  const xm = prn[0];
  const prof = (y) => { let s = 0, n = 0; for (let d = -2; d <= 2; d++) { const v = at(xm + d, y); if (!Number.isNaN(v)) { s += v; n++; } } return n ? s / n : NaN; };
  const argExt = (ya, yb, sign) => { let best = null; for (let y = Math.round(Math.min(ya, yb)); y <= Math.max(ya, yb); y++) { const v = prof(y); if (!Number.isNaN(v) && (!best || sign * v > sign * best[1])) best = [y, v]; } return best[0]; };
  const sn = argExt(prn[1] - mm(24), prn[1] - mm(5), -1);
  const ls = argExt(sn - mm(22), sn - mm(4), 1);
  const stm = argExt(ls - mm(10), ls - mm(1), -1);
  const li = argExt(stm - mm(14), stm - mm(1.5), 1);
  const n = argExt(prn[1] + mm(22), prn[1] + mm(55), -1);
  // Křídla nosu: v řádku kousek nad podnosím největší pokles výšky směrem ven.
  const alar = (s) => {
    const y = sn + mm(4);
    let best = null;
    for (let d = mm(9); d < mm(30); d++) {
      const g = at(xm + s * (d + 1), y) - at(xm + s * (d - 1), y);
      if (!Number.isNaN(g) && (!best || g < best[1])) best = [xm + s * d, g];
    }
    return [best[0], y];
  };
  // Ústní štěrbina: rýha (vertikálně lokální minimum) sledovaná od středu do koutků.
  const D2 = (x, y) => at(x, y + mm(2)) + at(x, y - mm(2)) - 2 * at(x, y);
  const groove = (s) => {
    const pts = [];
    let y = stm, ref = null;
    for (let d = 0; d < mm(40); d += 0.5) {
      const x = xm + s * d;
      let best = null;
      for (let yy = y - mm(1.2); yy <= y + mm(1.2); yy += 0.25) { const v = D2(x, yy); if (!Number.isNaN(v) && (!best || v > best[1])) best = [yy, v]; }
      if (!best) break;
      ref ??= best[1];
      if (d > mm(12) && best[1] < 0.18 * ref) break;
      y = best[0];
      pts.push([x, y]);
    }
    return pts;
  };
  const gL = groove(1), gR = groove(-1);
  // Oči: zavřená víčka tvoří ostrou vodorovnou rýhu. V každém sloupci pásu
  // pod kořenem nosu najdeme nejostřejší rýhu, střed oka je těžiště silných.
  const D2e = (x, y) => at(x, y + mm(1.5)) + at(x, y - mm(1.5)) - 2 * at(x, y);
  const eye = (s) => {
    const col = [];
    for (let d = mm(12); d < mm(50); d++) {
      const x = Math.round(xm + s * d);
      let best = null;
      for (let y = Math.round(n - mm(24)); y < n + mm(2); y++) { const v = D2e(x, y); if (!Number.isNaN(v) && (!best || v > best[1])) best = [y, v]; }
      if (best) col.push([x, best[0], best[1]]);
    }
    const mx = Math.max(...col.map((c) => c[2]));
    let sx = 0, sy = 0, sw = 0;
    for (const [x, y, v] of col) if (v > 0.4 * mx) { sx += x * v; sy += y * v; sw += v; }
    return [sx / sw, sy / sw];
  };
  return {
    prn: prn.slice(0, 2), n: [xm, n], sn: [xm, sn], ls: [xm, ls], st: [xm, stm], li: [xm, li],
    alL: alar(1), alR: alar(-1), chL: gL.at(-1), chR: gR.at(-1), eyeL: eye(1), eyeR: eye(-1),
    groove: [...gR.reverse(), ...gL.slice(1)],
  };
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
