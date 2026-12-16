import { Mesh } from '../mesh.js';
import { ellipsoid } from '../primitives.js';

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
export const skullLandmarks = () => DATA?.lm ?? null;

const MANDIBLE_POINTS = /^(condylion|coronion|gonion|infradentale|pogonion|gnathion|menton)/;

/** Střed otáčení čelisti (mezi kloubními výběžky) v mm. */
function hingeMm() {
  const a = DATA.lm.condylion_L, b = DATA.lm.condylion_R;
  return [0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

/** Rozměry lebky v mm pro umístění do postavy. */
export function skullMetrics() {
  const c = DATA.cranium.grid, m = DATA.mandible.grid, lm = DATA.lm;
  return {
    top: c.max[1], bottom: m.min[1], height: c.max[1] - m.min[1],
    fmZ: (lm.basion[2] + lm.opisthion[2]) / 2, basionY: lm.basion[1],
  };
}

const mul = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
// Součin matic 3×3 uložených po sloupcích.
const mm3 = (A, B) => { const o = []; for (let j = 0; j < 3; j++) o.push(...mul(A, [B[3 * j], B[3 * j + 1], B[3 * j + 2]])); return o; };

function meshPart(name, src, c, s, R) {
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
  for (const x of [g.min[0], g.max[0]]) for (const y of [g.min[1], g.max[1]]) for (const z of [g.min[2], g.max[2]]) {
    const w = mul(R, [x * s, y * s, z * s]);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], c[k] + w[k]); max[k] = Math.max(max[k], c[k] + w[k]); }
  }
  m.shape = { t: 'grid', c, s, R, g, min, max };
  return m;
}

/**
 * Díly lebky ve světě.
 * @param c   poloha počátku lebky (střed poria) v metrech
 * @param s   metry na mm modelu
 * @param jaw otevření úst v radiánech (otočení čelisti kolem kloubů)
 * @param R   natočení lebky (9 čísel po sloupcích), výchozí bez natočení
 */
export function skullParts({ c, s, jaw = 0, R = [1, 0, 0, 0, 1, 0, 0, 0, 1], markers = false, markerR = 1.6 }) {
  const parts = [meshPart('Lebka', DATA.cranium, c, s, R)];
  // Čelist: otočení kolem osy X procházející klouby.
  const h = hingeMm(), ca = Math.cos(jaw), sa = Math.sin(jaw);
  const Rj = mm3(R, [1, 0, 0, 0, ca, sa, 0, -sa, ca]);
  const hw = mul(R, h.map((v) => v * s)), hj = mul(Rj, h.map((v) => v * s));
  const cm = [c[0] + hw[0] - hj[0], c[1] + hw[1] - hj[1], c[2] + hw[2] - hj[2]];
  parts.push(meshPart('Dolni_celist', DATA.mandible, cm, s, Rj));
  if (markers) {
    for (const [k, p] of Object.entries(DATA.lm)) {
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
