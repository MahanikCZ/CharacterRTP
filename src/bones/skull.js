import { Mesh } from '../mesh.js';
import { ellipsoid } from '../primitives.js';
import { fitTps, evalTps } from './tps.js';
import { variantLandmarks, variantTargets } from './skullvariant.js';

/**
 * Lebka a dolní čelist ze skutečného modelu (připravený v tools/skull):
 * síť v mm (počátek ve středu poria, frankfurtská rovina, +Y nahoru, +Z dopředu)
 * a k ní vzdálenostní pole na mřížce 2 mm, aby lebka šla spojit do jednoho těla.
 *
 * Data načte main.js (setSkullData). Bez nich (např. testy v Node) se
 * místo lebky použije elipsoid hlavy.
 */
let DATA = null;

/** Rozbalí skull.bin: [uint32 délka hlavičky][JSON hlavička][binární bloky]. */
export function setSkullData(buffer, landmarksJson) {
  const dv = new DataView(buffer);
  const hl = dv.getUint32(0, true);
  const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, hl)));
  const base = 4 + hl;
  const get = (name) => {
    const h = hdr[name];
    const T = { float32: Float32Array, uint32: Uint32Array, int8: Int8Array }[h.dtype];
    return new T(buffer.slice(base + h.off, base + h.off + h.len * T.BYTES_PER_ELEMENT));
  };
  const part = (n) => ({ pos: get(`${n}_pos`), nrm: get(`${n}_nrm`), idx: get(`${n}_idx`), grid: { ...hdr[`${n}_grid`], data: get(`${n}_sdf`) } });
  DATA = { cranium: part('cranium'), mandible: part('mandible'), lm: landmarksJson.landmarks };
}
export const skullReady = () => DATA !== null;

// ---------- Varianty (pohlaví, věk, populace) ----------
// Body se přesunou podle skullvariant.js a celá lebka i čelist se deformují
// jednou společnou thin-plate spline, takže zuby a klouby čelisti stále sedí.
const cache = new Map(); // klíč varianty → hotová lebka (pár posledních)

/** Je varianta totožná s výchozí lebkou? (pak se nic nepočítá) */
function isIdentity(v) {
  const { ratio, shape } = variantTargets(v);
  return Object.values(ratio).every((r) => Math.abs(r - 1) < 1e-6)
    && Object.values(shape).every((d) => d.every((x) => Math.abs(x) < 1e-6));
}

function warpPart(src, t) {
  const n = src.pos.length, pos = new Float32Array(n), o = [0, 0, 0];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i += 3) {
    evalTps(t, src.pos[i], src.pos[i + 1], src.pos[i + 2], o);
    for (let k = 0; k < 3; k++) { pos[i + k] = o[k]; min[k] = Math.min(min[k], o[k]); max[k] = Math.max(max[k], o[k]); }
  }
  // Normály znovu z deformovaných trojúhelníků (vážené plochou).
  const nrm = new Float32Array(n), idx = src.idx;
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const j of [a, b, c]) { nrm[j] += nx; nrm[j + 1] += ny; nrm[j + 2] += nz; }
  }
  for (let i = 0; i < n; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l;
  }
  return { pos, nrm, idx, grid: src.grid, box: { min, max } };
}

/**
 * Lebka pro variantu: { cranium, mandible, lm, inv, k, targets }.
 * inv = spline zpět (z deformované lebky do původní), aby šlo číst vzdálenostní pole;
 * k = průměrné zvětšení (vzdálenosti z pole se jím násobí).
 */
export function skullGeometry(variant) {
  if (!variant || isIdentity(variant)) {
    return { cranium: DATA.cranium, mandible: DATA.mandible, lm: DATA.lm, inv: null, k: 1 };
  }
  const key = JSON.stringify(variant);
  if (cache.has(key)) return cache.get(key);
  const res = variantLandmarks(DATA.lm, variant);
  const names = Object.keys(DATA.lm);
  const src = names.map((k) => DATA.lm[k]), dst = names.map((k) => res.L[k]);
  const fwd = fitTps(src, dst), inv = fitTps(dst, src);
  // Průměrné zvětšení: třetí odmocnina determinantu afinní části.
  const a = fwd.a, det = a[3] * (a[7] * a[11] - a[10] * a[8]) - a[6] * (a[4] * a[11] - a[10] * a[5]) + a[9] * (a[4] * a[8] - a[7] * a[5]);
  const geo = {
    cranium: warpPart(DATA.cranium, fwd), mandible: warpPart(DATA.mandible, fwd),
    lm: res.L, inv, k: Math.cbrt(Math.abs(det)), result: res,
  };
  cache.set(key, geo);
  if (cache.size > 6) cache.delete(cache.keys().next().value);
  return geo;
}

/** Měřicí body varianty (bez varianty výchozí lebky). */
export const skullLandmarks = (variant) => (DATA ? skullGeometry(variant).lm : null);

const MANDIBLE_POINTS = /^(condylion|coronion|gonion|infradentale|pogonion|gnathion|menton)/;

/** Střed otáčení čelisti (mezi kloubními výběžky) v mm. */
function hingeMm(lm) {
  const a = lm.condylion_L, b = lm.condylion_R;
  return [0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

/** Rozměry lebky v mm pro umístění do postavy. */
export function skullMetrics(variant) {
  const G = skullGeometry(variant), lm = G.lm;
  const top = G.cranium.box?.max[1] ?? G.cranium.grid.max[1], bottom = G.mandible.box?.min[1] ?? G.mandible.grid.min[1];
  return {
    top, bottom, height: top - bottom,
    fmZ: (lm.basion[2] + lm.opisthion[2]) / 2, basionY: lm.basion[1],
  };
}

const mul = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
// Součin matic 3×3 uložených po sloupcích.
const mm3 = (A, B) => { const o = []; for (let j = 0; j < 3; j++) o.push(...mul(A, [B[3 * j], B[3 * j + 1], B[3 * j + 2]])); return o; };

function meshPart(name, src, c, s, R, G) {
  const vertices = [], normals = [], faces = [];
  const { pos, nrm, idx } = src;
  for (let i = 0; i < pos.length; i += 3) {
    const w = mul(R, [pos[i] * s, pos[i + 1] * s, pos[i + 2] * s]);
    vertices.push([c[0] + w[0], c[1] + w[1], c[2] + w[2]]);
    normals.push(mul(R, [nrm[i], nrm[i + 1], nrm[i + 2]]));
  }
  for (let i = 0; i < idx.length; i += 3) faces.push([idx[i], idx[i + 1], idx[i + 2]]);
  const m = new Mesh({ name, vertices, faces, smooth: true, normals });
  const g = src.grid, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const bx = src.box ?? g; // u varianty obálka deformované sítě
  for (const x of [bx.min[0], bx.max[0]]) for (const y of [bx.min[1], bx.max[1]]) for (const z of [bx.min[2], bx.max[2]]) {
    const w = mul(R, [x * s, y * s, z * s]);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], c[k] + w[k]); max[k] = Math.max(max[k], c[k] + w[k]); }
  }
  m.shape = { t: 'grid', c, s, R, g, min, max };
  if (G.inv) { m.shape.tps = G.inv; m.shape.scale = G.k; }
  return m;
}

/**
 * Díly lebky ve světě.
 * @param c   poloha počátku lebky (střed poria) v metrech
 * @param s   metry na mm modelu
 * @param jaw otevření úst v radiánech (otočení čelisti kolem kloubů)
 * @param R   natočení lebky (9 čísel po sloupcích), výchozí bez natočení
 */
export function skullParts({ c, s, jaw = 0, R = [1, 0, 0, 0, 1, 0, 0, 0, 1], markers = false, markerR = 1.6, variant = null }) {
  const G = skullGeometry(variant);
  const parts = [meshPart('Lebka', G.cranium, c, s, R, G)];
  // Čelist: otočení kolem osy X procházející klouby.
  const h = hingeMm(G.lm), ca = Math.cos(jaw), sa = Math.sin(jaw);
  const Rj = mm3(R, [1, 0, 0, 0, ca, sa, 0, -sa, ca]);
  const hw = mul(R, h.map((v) => v * s)), hj = mul(Rj, h.map((v) => v * s));
  const cm = [c[0] + hw[0] - hj[0], c[1] + hw[1] - hj[1], c[2] + hw[2] - hj[2]];
  parts.push(meshPart('Dolni_celist', G.mandible, cm, s, Rj, G));
  if (markers) {
    for (const [k, p] of Object.entries(G.lm)) {
      const onJaw = MANDIBLE_POINTS.test(k);
      const w = mul(onJaw ? Rj : R, p.map((v) => v * s)), o = onJaw ? cm : c;
      const r = markerR * s;
      const m = ellipsoid(`Bod_${k}`, [o[0] + w[0], o[1] + w[1], o[2] + w[2]], [r, r, r], 12);
      m.helper = true; // jen pro kontrolu: nespojuje se do těla a neexportuje se
      parts.push(m);
    }
  }
  return parts;
}
