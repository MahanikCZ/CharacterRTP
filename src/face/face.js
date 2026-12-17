// Neutrální obličej z lebky (forenzní rekonstrukce). Bez importů z Three.js,
// aby šlo běžet ve Workeru i v Node.
//
// Postup:
//  1. Na lebku se „zapíchají“ kolíky tloušťky měkkých tkání (tissue.js).
//  2. Povrch kůže je vzdálenostní pole: vzdálenost ke kosti minus tloušťka
//     tkáně (hladce interpolovaná z kolíků), hladce sjednocená s tvary, které
//     kolíky neurčí: víčka přes oční kouli, nos podle nosního otvoru a trny,
//     krk (eliptická trubka) a výplň zvukovodu.
//  3. Na povrch se promítne vždy stejná šablona sítě: čtyřúhelníky kolem
//     hlavy a krku, čtvercová čepička na temeni a vložené „záplaty“ s kruhy
//     hran kolem očí a úst. Řádky a sloupce šablony jsou ukotvené na oči
//     a ústa, takže síť má u každé lebky stejnou topologii (pro tvarové klíče).
//
// Souřadnice v mm v rámci lebky: počátek ve středu poria, frankfurtská rovina,
// +Y nahoru, +Z dopředu, +X levá strana postavy.

import { evalTps } from '../bones/tps.js';
import { TISSUE_POINTS, tissueDepth } from './tissue.js';
import { maskField } from './mask.js';

// ---------- Šablona sítě (pevná topologie) ----------
export const TEMPLATE = {
  N: 128, // sloupců kolem hlavy
  R: 64, // řádků od okraje čepičky po spodek krku
  rowEye: 16, rowMouth: 31, // řádky ukotvené na střed oka a ústní štěrbinu
  colEye: 8, colEar: 32, // sloupce ukotvené na střed oka a zvukovod
  eye: { c0: 2, c1: 14, r0: 12, r1: 20, rings: 3 },
  mouth: { c0: -10, c1: 10, r0: 27, r1: 35, rings: 4, bag: [[1.5, 2.5], [3, 5], [4.5, 9], [5.5, 14]] },
  capElev: 40, // úhel (°) okraje čepičky nad středem hlavy
};

/** Šablona s k-krát hustší sítí (stejné kotvy a oblasti, jen víc řádků a sloupců). */
export function templateScaled(k) {
  const T = TEMPLATE;
  if (k === 1) return T;
  return {
    ...T, N: T.N * k, R: T.R * k, rowEye: T.rowEye * k, rowMouth: T.rowMouth * k, colEye: T.colEye * k, colEar: T.colEar * k,
    eye: { c0: T.eye.c0 * k, c1: T.eye.c1 * k, r0: T.eye.r0 * k, r1: T.eye.r1 * k, rings: T.eye.rings * k },
    mouth: { ...T.mouth, c0: T.mouth.c0 * k, c1: T.mouth.c1 * k, r0: T.mouth.r0 * k, r1: T.mouth.r1 * k, rings: T.mouth.rings * k },
  };
}

const D2R = Math.PI / 180;
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Hladké minimum (sjednocení s oblým přechodem šířky k). */
// Řešení soustavy 3×3 (Cramerovo pravidlo).
function solve3(A, b) {
  const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D = det(A);
  return [0, 1, 2].map((k) => det(A.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)))) / D);
}

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Kužel se zaoblenými konci mezi body a, b (poloměry ra, rb), přibližná vzdálenost. */
function roundCone(x, y, z, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return len(px - bx * h, py - by * h, pz - bz * h) - lerp(ra, rb, h);
}

/** Přibližná vzdálenost k elipsoidu (střed c, poloosy r). */
function ellDist(x, y, z, c, r) {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2];
  const k0 = len(dx / r[0], dy / r[1], dz / r[2]);
  const k1 = len(dx / (r[0] * r[0]), dy / (r[1] * r[1]), dz / (r[2] * r[2]));
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
}

// ---------- Paprsek proti trojúhelníkům lebky (pro kolíky) ----------
export function raycastMesh(parts, o, d) {
  let best = Infinity, bn = null;
  for (const { pos, idx } of parts) {
    for (let i = 0; i < idx.length; i += 3) {
      const a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2];
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-9) continue;
      const inv = 1 / det, tx = o[0] - pos[a], ty = o[1] - pos[a + 1], tz = o[2] - pos[a + 2];
      const u = (tx * px + ty * py + tz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > 0 && t < best) { best = t; bn = [e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x]; }
    }
  }
  if (!bn) return null;
  const l = len(...bn);
  return { t: best, n: bn.map((v) => v / l) };
}

/** Kolíky tloušťky tkání: základna na kosti, směr a délka. */
export function placePegs(G, sex, age, bmi) {
  const L = G.lm, pegs = [];
  for (const p of TISSUE_POINTS) {
    const t = tissueDepth(p, sex, age, bmi);
    for (const s of p.sym ? [1, -1] : [1]) {
      const g = p.guess(L, s), dr = p.dir(s), dl = len(...dr), d = dr.map((v) => v / dl);
      const o = [g[0] + d[0] * 160, g[1] + d[1] * 160, g[2] + d[2] * 160];
      const hit = raycastMesh([G.cranium, G.mandible], o, d.map((v) => -v));
      if (!hit) continue;
      const base = [o[0] - d[0] * hit.t, o[1] - d[1] * hit.t, o[2] - d[2] * hit.t];
      let n = hit.n;
      if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0) n = n.map((v) => -v);
      const h = [n[0] + d[0], n[1] + d[1], n[2] + d[2]], hl = len(...h);
      const dir = h.map((v) => v / hl);
      pegs.push({ id: p.id, label: p.label, side: p.sym ? (s > 0 ? 'L' : 'R') : '', base, dir, t,
        tip: [base[0] + dir[0] * t, base[1] + dir[1] * t, base[2] + dir[2] * t] });
    }
  }
  return pegs;
}

// ---------- Pravidla pro oči, nos, ústa a krk ----------
export function featureRules(G, pegs, sex, age, bmi) {
  const L = G.lm;
  const size = len(L.glabella[0] - L.opisthocranion[0], L.glabella[1] - L.opisthocranion[1], L.glabella[2] - L.opisthocranion[2]) / 186;
  const faceH = L.nasion[1] - L.menton[1];

  // Oči: oční koule 24 mm uprostřed očnice; rohovka asi 16 mm před
  // vnějším okrajem očnice (Stephan a kol. 2009), koutky podle slzné kosti
  // a vnějšího okraje očnice (vnitřní asi 3,5 mm od dacryonu, vnější asi
  // 4,5 mm dovnitř od okraje), oční štěrbina asi 10 mm vysoká.
  const eyeR = 12 * Math.min(1, 0.92 + 0.08 * smooth01((age - 6) / 10));
  const eyes = [1, -1].map((s) => {
    const sd = s > 0 ? 'L' : 'R', g = (k) => L[`${k}_${sd}`];
    const pts = ['orbitale', 'supraorbitale', 'ectoconchion', 'dacryon'].map(g);
    const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4 + 0.5;
    const E = [cx, cy, g('ectoconchion')[2] + 16 * size - (eyeR + 0.5)];
    const ageDrop = Math.max(0, age - 40) * 0.03; // s věkem víčka mírně klesají
    return {
      s, E, r: eyeR,
      en: [g('dacryon')[0] + s * 3.5 * size, cy - 1.0, g('dacryon')[2] + 4],
      ex: [g('ectoconchion')[0] - s * 4.5 * size, cy + 1.5 - ageDrop, g('ectoconchion')[2] + 8 * size],
      up: cy + 5.0 * size - ageDrop, lo: cy - 4.8 * size,
    };
  });

  // Nos: šířka křídel ≈ šířka nosního otvoru + 10 mm, podnosí asi 11 mm před
  // nosní trnem, špička nosu podle délky a polohy trnu (Rynn a kol. 2010).
  const ans = L.nasospinale, apW = len(L.alare_L[0] - L.alare_R[0], 0, 0);
  const tipK = (0.92 + 0.08 * sex) * size;
  const alarHalf = (apW + 10 * size) / 2;
  const nose = {
    prn: [0, ans[1] + 5 * tipK, ans[2] + 31 * tipK],
    sn: [0, ans[1] - 3 * size, ans[2] + 11 * size],
    dorsumA: [0, L.rhinion[1] - 1, L.rhinion[2] - 3], dorsumR: 5.5 * size,
    tipR: 9.5 * tipK, alarHalf, alarY: ans[1] + 5 * size, alarZ: (L.alare_L[2] + L.alare_R[2]) / 2 + 9 * size,
  };
  nose.tipC = [0, nose.prn[1] - 1.5, nose.prn[2] - nose.tipR];

  // Ústa: štěrbina asi 2 mm nad hranou horních řezáků (s věkem klesá),
  // koutky zhruba pod vnitřním okrajem duhovky.
  const incisal = upperIncisal(G);
  const mouth = {
    y: incisal[1] + (2 - Math.max(0, age - 30) * 0.06) * size,
    halfW: (Math.abs(eyes[0].E[0]) + Math.abs(eyes[1].E[0])) / 2 - 6 * size,
  };

  // Krk: obvod asi 38,5 cm muž, 33 cm žena (+0,6 cm na jednotku BMI),
  // průřez širší než hlubší, osa mírně skloněná dopředu.
  const neckC = (330 + 55 * sex + 6 * (bmi - (22.5 + 0.8 * sex))) * (age < 18 ? lerp(0.78, 1, smooth01((age - 6) / 12)) : 1);
  const ab = neckC / Math.PI;
  const neck = {
    a: 0.528 * ab, b: 0.472 * ab,
    yTop: L.basion[1] + 5 * size, zTop: L.basion[2] - 4 * size,
    yBot: L.menton[1] - 0.8 * faceH, zBotOff: -12 * size,
  };
  neck.zAt = (y) => neck.zTop + neck.zBotOff * Math.min(1, Math.max(0, (neck.yTop - y) / (neck.yTop - neck.yBot)));

  return { size, bmi, eyes, nose, mouth, neck, incisal, porion: [L.porion_L, L.porion_R] };
}

/** Hrana horních řezáků (nejnižší bod lebky vpředu u střední čáry). */
function upperIncisal(G) {
  const P = G.cranium.pos;
  let best = null;
  for (let i = 0; i < P.length; i += 3) {
    if (Math.abs(P[i]) < 4 && P[i + 2] > G.lm.prosthion[2] - 15 && P[i + 1] < G.lm.prosthion[1] && (!best || P[i + 1] < best[1])) best = [P[i], P[i + 1], P[i + 2]];
  }
  return best ?? [0, G.lm.prosthion[1] - 8, G.lm.prosthion[2] + 4];
}

// ---------- Vzdálenostní pole kůže ----------
/**
 * Vzdálenost z mřížky lebky. Mimo mřížku se vezme hodnota v nejbližším bodě
 * mřížky plus vzdálenost k ní (gridDistance by tam dal jen spodní odhad,
 * a kůže by se pak „lepila“ na kvádr mřížky).
 */
function boneGrid(g, x, y, z) {
  const [ox, oy, oz] = g.origin, st = g.step, [nx, ny, nz] = g.dims;
  let fx = (x - ox) / st, fy = (y - oy) / st, fz = (z - oz) / st;
  const cx = Math.min(nx - 1, Math.max(0, fx)), cy = Math.min(ny - 1, Math.max(0, fy)), cz = Math.min(nz - 1, Math.max(0, fz));
  const out = len(fx - cx, fy - cy, fz - cz) * st;
  fx = cx; fy = cy; fz = cz;
  const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(ny - 2, Math.floor(fy)), k = Math.min(nz - 2, Math.floor(fz));
  const u = fx - i, v = fy - j, w = fz - k, d = g.data;
  const at = (a, b, c) => d[(a * ny + b) * nz + c];
  const c00 = lerp(at(i, j, k), at(i + 1, j, k), u), c10 = lerp(at(i, j + 1, k), at(i + 1, j + 1, k), u);
  const c01 = lerp(at(i, j, k + 1), at(i + 1, j, k + 1), u), c11 = lerp(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u);
  return lerp(lerp(c00, c10, v), lerp(c01, c11, v), w) * g.unit + out;
}

function makeSkin(G, pegs, F, mask = null) {
  const cg = G.cranium.grid, mg = G.mandible.grid, inv = G.inv, k = G.k ?? 1, T = [0, 0, 0];
  const bone = (x, y, z) => {
    if (inv) { evalTps(inv, x, y, z, T); return Math.min(boneGrid(cg, T[0], T[1], T[2]), boneGrid(mg, T[0], T[1], T[2])) * k; }
    return Math.min(boneGrid(cg, x, y, z), boneGrid(mg, x, y, z));
  };
  // Tloušťka: vážený průměr kolíků (váha klesá do vzdálenosti RW), mimo ně 6 mm.
  const RW = 42 * F.size, RW2 = RW * RW, n = pegs.length;
  const pb = new Float64Array(3 * n), pt = new Float64Array(n);
  pegs.forEach((p, i) => { pb.set(p.base, 3 * i); pt[i] = p.t; });
  const thick = (x, y, z) => {
    let ws = 1e-3, ts = 6e-3;
    for (let i = 0; i < n; i++) {
      const dx = x - pb[3 * i], dy = y - pb[3 * i + 1], dz = z - pb[3 * i + 2];
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 >= RW2) continue;
      const q = 1 - r2 / RW2, w = q * q * q;
      ws += w; ts += w * pt[i];
    }
    return ts / ws;
  };
  const { eyes, nose: N, neck: K } = F;
  const orbit = eyes.map((e) => ({ c: [e.E[0], e.E[1], e.E[2] - 2], r: [16 * F.size, 13 * F.size, 10 * F.size] }));
  const ears = F.porion.map((p) => [p[0], p[1] - 4, p[2]]);
  const nose = (x, y, z) => {
    let d = roundCone(x, y, z, N.dorsumA, N.tipC, N.dorsumR, N.tipR);
    d = smin(d, roundCone(x, y, z, N.tipC, [0, N.sn[1] + 2, N.sn[2] - 4], N.tipR * 0.75, 3.5 * F.size), 4);
    for (const s of [1, -1]) d = smin(d, ellDist(x, y, z, [s * (N.alarHalf - 6 * F.size), N.alarY, N.alarZ], [7.5 * F.size, 7 * F.size, 9.5 * F.size]), 5);
    return d;
  };
  // Kůže nad kostí se upeče do mřížky a rozmaže: skutečná kůže nekopíruje
  // drobné hrany kosti (svaly a tuk vyplní prohlubně), zbylá pravidla
  // (oči, nos, krk) se pak přidají přesně.
  // Svaly, které vyplní prohlubně lebky: spánkový sval ve spánkové jámě
  // a žvýkač mezi lícním obloukem a úhlem čelisti.
  const fat = 0.25 * (F.bmi - 23), sz = F.size;
  const muscles = [1, -1].map((s) => ({
    tc: [s * 46 * sz, 20 * sz, 24 * sz], tr: [25 * sz + fat, 40 * sz, 46 * sz],
    ma: [s * (59 * sz + fat), 0, 38 * sz], mb: [s * (50 * sz + fat), -55 * sz, 28 * sz],
    // Tukový polštář tváře pod lícní kostí.
    cc: [s * (47 * sz + fat), -27 * sz, 56 * sz], cr: [17 * sz + fat, 17 * sz, 20 * sz],
  }));
  const raw = (x, y, z) => {
    const b = bone(x, y, z);
    let d = b > 45 || b < -12 ? b - 8 : b - thick(x, y, z);
    for (const m of muscles) {
      if (m.tc[0] * x <= 0) continue;
      d = smin(d, ellDist(x, y, z, m.tc, m.tr), 10);
      d = smin(d, roundCone(x, y, z, m.ma, m.mb, 11 * sz, 10 * sz), 10);
      d = smin(d, ellDist(x, y, z, m.cc, m.cr), 10);
    }
    return d;
  };
  const bk = bake(raw, [-115, -135, -125], [115, 150, 150], 2.5 * Math.max(0.8, F.size), 10);
  const base = (x, y, z) => {
    let d = bk(x, y, z);
    for (const o of orbit) d = smin(d, ellDist(x, y, z, o.c, o.r), 6);
    for (const e of eyes) d = smin(d, len(x - e.E[0], y - e.E[1], z - e.E[2]) - (e.r + 1.6), 7);
    for (const c of ears) d = smin(d, len(x - c[0], y - c[1], z - c[2]) - 8 * F.size, 6);
    if (!mask && z > 60 && Math.abs(x) < 40 && y < 40 && y > -45) d = smin(d, nose(x, y, z), 3);
    // Krk: eliptická trubka, nahoře končí uvnitř hlavy.
    const nz = K.zAt(y), q = len(x / K.a, 0, (z - nz) / K.b);
    const dn = Math.max((q - 1) * Math.min(K.a, K.b), y - K.yTop);
    return smin(d, dn, 22 * F.size);
  };
  // Rty: červeň horního a dolního rtu jako řetěz polštářků podél oblouku
  // úst (sleduje zakřivení obličeje), nad a pod ústní štěrbinou; dolní ret
  // je plnější, ke koutkům se rty ztenčují.
  const Mo = F.mouth, lips = [];
  let z0 = 0;
  for (let i = -3; i <= 3; i++) {
    const t = i / 3.6, x = t * Mo.halfW, w = Math.cos((t * Math.PI) / 2);
    const zs = traceIn(base, [x, Mo.y, 0], [0, 0, 1], 260)[2];
    if (i === 0) z0 = zs;
    lips.push({ c: [x, Mo.y + (1 + 3.2 * w) * F.size, zs - 4.5 * F.size], r: [Mo.halfW * 0.34, (1.2 + 3 * w) * F.size, 5.5 * F.size] });
    lips.push({ c: [x, Mo.y - (1.2 + 3.6 * w) * F.size, zs - 5.6 * F.size], r: [Mo.halfW * 0.34, (1.2 + 3.4 * w) * F.size, 6 * F.size] });
  }
  if (mask) {
    // Nos a rty z referenční masky (mask.js): výšky natažené na body z lebky.
    const L = G.lm, n = F.nose, sz = F.size, Mw = Mo.halfW;
    const T = {
      n: [0, L.nasion[1]], prn: [0, n.prn[1]], sn: [0, n.sn[1]], st: [0, Mo.y],
      chL: [Mw, Mo.y], chR: [-Mw, Mo.y], alL: [n.alarHalf, n.sn[1] + 4 * sz], alR: [-n.alarHalf, n.sn[1] + 4 * sz],
      eyeL: F.eyes[0].E.slice(0, 2), eyeR: F.eyes[1].E.slice(0, 2),
    };
    const ex = Math.abs(F.eyes[0].E[0]), eyY = F.eyes[0].E[1], chin = L.menton;
    const region = {
      nose: { c: [0, (L.nasion[1] + n.sn[1]) / 2], r: [n.alarHalf + 13 * sz, (L.nasion[1] - n.sn[1]) / 2 + 9 * sz] },
      mouth: { c: [0, Mo.y - 3 * sz], r: [Mw + 15 * sz, 23 * sz] },
      face: { c: [0, (eyY + 24 * sz + chin[1]) / 2], r: [ex + 26 * sz, (eyY + 24 * sz - chin[1]) / 2] },
      eyes: F.eyes.map((e) => ({ c: [e.E[0], e.E[1]], r: [e.r + 3 * sz, e.r * 0.75] })),
    };
    const M = maskField(mask, T, (x, y) => traceIn(base, [x, y, 0], [0, 0, 1], 260)[2], region);
    // Nosní dírky: výšková mapa zepředu spodek nosu nevidí, vyhloubíme je.
    const ml = M.lm, nw = (Math.abs(ml.alL[0]) + Math.abs(ml.alR[0])) / 2;
    const yU = ml.sn[1] + 2.5 * sz, zS = M.Z(0, ml.sn[1] - 1), zP = M.Z(0, ml.prn[1]);
    const nostrils = [1, -1].map((s) => ({ c: [s * nw * 0.45, yU - 1.5 * sz, lerp(zS, zP, 0.45)], r: [nw * 0.24, 3.2 * sz, Math.max(3, (zP - zS) * 0.3)] }));
    const skin = (x, y, z) => {
      let d = skinM(x, y, z);
      if (Math.abs(y - yU) < 10 && Number.isFinite(zS)) for (const nn of nostrils) d = Math.max(d, -ellDist(x, y, z, nn.c, nn.r));
      return d;
    };
    const skinM = (x, y, z) => {
      const d = base(x, y, z);
      if (z < 40) return d; // maska platí jen vpředu na obličeji
      let w = M.W(x, y);
      if (w <= 0) return d;
      const Z = M.Z(x, y);
      if (!Number.isFinite(Z)) return d;
      w *= smooth01((z - (Z - 45)) / 15); // hluboko za povrchem obličeje už ne
      const gx = (M.Z(x + 0.5, y) - M.Z(x - 0.5, y)) || 0, gy = (M.Z(x, y + 0.5) - M.Z(x, y - 0.5)) || 0;
      return (1 - w) * d + w * (z - Z) / Math.sqrt(1 + gx * gx + gy * gy);
    };
    skin.base = base;
    skin.groove = M.groove;
    Mo.halfW = (Math.abs(M.groove[0][0]) + Math.abs(M.groove.at(-1)[0])) / 2; // koutky podle masky
    return skin;
  }
  const skin = (x, y, z) => {
    let d = base(x, y, z);
    if (Math.abs(y - Mo.y) < 20 && z > z0 - 40) for (const l of lips) d = smin(d, ellDist(x, y, z, l.c, l.r), 3);
    return d;
  };
  skin.base = base;
  return skin;
}

/**
 * Upeče pole do mřížky (krok st) a rozmaže ho (passes × filtr 1-2-1 v každé ose).
 * Vrací funkci s trilineární interpolací; mimo mřížku volá původní pole.
 */
function bake(fn, lo, hi, st, passes) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / st) + 1), [nx, ny, nz] = n;
  let a = new Float32Array(nx * ny * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) a[(i * ny + j) * nz + k] = fn(lo[0] + i * st, lo[1] + j * st, lo[2] + k * st);
  let b = new Float32Array(a.length);
  const strides = [ny * nz, nz, 1];
  for (let p = 0; p < passes; p++) for (let ax = 0; ax < 3; ax++) {
    const sd = strides[ax], m = n[ax];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const id = (i * ny + j) * nz + k, c = [i, j, k][ax];
      const l = c > 0 ? a[id - sd] : a[id], r = c < m - 1 ? a[id + sd] : a[id];
      b[id] = 0.25 * l + 0.5 * a[id] + 0.25 * r;
    }
    [a, b] = [b, a];
  }
  return (x, y, z) => {
    const fx = (x - lo[0]) / st, fy = (y - lo[1]) / st, fz = (z - lo[2]) / st;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return fn(x, y, z);
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
    const at = (q, r, s2) => a[(q * ny + r) * nz + s2];
    return lerp(lerp(lerp(at(i, j, k), at(i + 1, j, k), u), lerp(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
      lerp(lerp(at(i, j, k + 1), at(i + 1, j, k + 1), u), lerp(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v), w);
  };
}

// ---------- Pomocné výpočty na poli ----------
function gradient(f, x, y, z, h = 0.4) {
  const gx = f(x + h, y, z) - f(x - h, y, z), gy = f(x, y + h, z) - f(x, y - h, z), gz = f(x, y, z + h) - f(x, y, z - h);
  const l = len(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}
/** Posune bod na povrch (pár Newtonových kroků po gradientu). */
function project(f, p, it = 3) {
  let [x, y, z] = p;
  for (let i = 0; i < it; i++) {
    const d = f(x, y, z);
    if (Math.abs(d) < 0.01) break;
    const g = gradient(f, x, y, z);
    x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
  }
  return [x, y, z];
}
/** První průsečík paprsku z bodu o ve směru d s povrchem, hledaný zvenku dovnitř. */
function traceIn(f, o, d, far = 230) {
  let t = far, prev = far;
  for (let i = 0; i < 200 && t > 0; i++) {
    const v = f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
    if (v < 0.02) {
      // Půlení intervalu mezi posledním bodem venku a tímto.
      let a = t, b = prev;
      for (let j = 0; j < 12 && v < 0; j++) {
        const m = (a + b) / 2;
        if (f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) < 0) a = m; else b = m;
      }
      const tt = v < 0 ? (a + b) / 2 : t;
      return [o[0] + d[0] * tt, o[1] + d[1] * tt, o[2] + d[2] * tt];
    }
    prev = t;
    t -= Math.max(0.3, v * 0.8);
  }
  return [o[0], o[1], o[2]];
}

// ---------- Stavba sítě ----------
/**
 * Postaví neutrální obličej.
 * @param G  lebka: { cranium:{pos,idx,grid}, mandible:{…}, inv, k, lm } (z skullGeometry)
 * @param o  { sex 0–1, age roky, bmi }
 * @returns { positions (mm), faces, pegs, eyes, neck, base, groups }
 */
export function buildFace(G, { sex = 1, age = 30, bmi = 23, mask = null, detail = 1 } = {}) {
  const TP = templateScaled(detail), N = TP.N, R = TP.R, H = N / 2;
  const pegs = placePegs(G, sex, age, bmi);
  const F = featureRules(G, pegs, sex, age, bmi);
  const f = makeSkin(G, pegs, F, mask);
  const L = G.lm;

  // Střed hlavy, odkud se paprsky promítají.
  const C = [0, L.porion_L[1] + 20 * F.size, (L.glabella[2] + L.opisthocranion[2]) / 2];
  const B = [0, F.neck.yBot, F.neck.zAt(F.neck.yBot)];

  // Úhly sloupců: ukotvené na střed oka a zvukovod, souměrné.
  const eyeE = F.eyes[0].E, thE = Math.atan2(Math.abs(eyeE[0]), eyeE[2] - C[2]);
  const por = L.porion_L, thP = Math.atan2(Math.abs(por[0]), por[2] - C[2]);
  const halfTh = (j) => {
    if (j <= TP.colEye) return (thE * j) / TP.colEye;
    if (j <= TP.colEar) return lerp(thE, thP, (j - TP.colEye) / (TP.colEar - TP.colEye));
    return lerp(thP, Math.PI, (j - TP.colEar) / (H - TP.colEar));
  };
  const theta = Array.from({ length: N }, (_, j) => (j <= H ? halfTh(j) : -halfTh(N - j)));

  // Profil sloupce: paprsky ze středu hlavy (nahoře) a pak z osy krku (dole).
  const e0 = TP.capElev * D2R, eLow = -50 * D2R;
  const ray = (th, v) => {
    let O, e;
    if (v < 0.5) { O = C; e = lerp(e0, eLow, v / 0.5); } else {
      const s = (v - 0.5) / 0.5;
      O = lerp3(C, B, s); e = eLow * (1 - s) ** 1.5;
    }
    return { O, d: [Math.cos(e) * Math.sin(th), Math.sin(e), Math.cos(e) * Math.cos(th)] };
  };
  const S = 160;
  const yEye = eyeE[1], yMouth = F.mouth.y;
  const grid = []; // grid[r][j] = [x,y,z], r = 0..R-1
  for (let r = 0; r < R; r++) grid.push(new Array(N));
  for (let j = 0; j < N; j++) {
    const th = theta[j];
    const pts = [], acc = [0];
    for (let i = 0; i < S; i++) {
      const { O, d } = ray(th, i / (S - 1));
      pts.push(traceIn(f, O, d));
      if (i) acc.push(acc[i - 1] + len(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    }
    const at = (s) => { // bod profilu v délce oblouku s
      let i = 1;
      while (i < S - 1 && acc[i] < s) i++;
      const t = (s - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]);
      return lerp3(pts[i - 1], pts[i], Math.min(1, Math.max(0, t)));
    };
    const cross = (y) => { // délka oblouku, kde profil poprvé klesne pod výšku y
      for (let i = 1; i < S; i++) if (pts[i][1] <= y && pts[i - 1][1] > y) return acc[i - 1] + (acc[i] - acc[i - 1]) * (pts[i - 1][1] - y) / (pts[i - 1][1] - pts[i][1]);
      return null;
    };
    const total = acc[S - 1];
    let sE = cross(yEye) ?? total * 0.27, sM = cross(yMouth) ?? total * 0.5;
    if (!(sE > 0.15 * total)) sE = 0.27 * total;
    if (!(sM > sE + 0.1 * total)) sM = sE + 0.23 * total;
    const anchors = [[0, 0], [TP.rowEye, sE], [TP.rowMouth, sM], [R - 1, total]];
    for (let r = 0; r < R; r++) {
      let a = 0;
      while (a < anchors.length - 2 && r > anchors[a + 1][0]) a++;
      const [r0, s0] = anchors[a], [r1, s1] = anchors[a + 1];
      const p = at(lerp(s0, s1, (r - r0) / (r1 - r0)));
      grid[r][j] = p;
    }
  }
  // ---------- Vrcholy a plochy ----------
  const V = [], Fc = [], pinned = [];
  const addV = (p, pin = false) => { V.push(p); pinned.push(pin); return V.length - 1; };
  const gi = []; // gi[r][j] index vrcholu mřížky
  // Čepička: čtverec (M+1)×(M+1), jeho obvod = řádek 0.
  const M = N / 4, cap = [];
  for (let a = 0; a <= M; a++) cap.push(new Array(M + 1).fill(-1));
  const boundary = []; // [ia, ib] v pořadí sloupců j = 0..N-1
  for (let ia = M / 2; ia < M; ia++) boundary.push([ia, M]);
  for (let ib = M; ib > 0; ib--) boundary.push([M, ib]);
  for (let ia = M; ia > 0; ia--) boundary.push([ia, 0]);
  for (let ib = 0; ib < M; ib++) boundary.push([0, ib]);
  for (let ia = 0; ia < M / 2; ia++) boundary.push([ia, M]);
  gi.push(new Array(N));
  boundary.forEach(([ia, ib], j) => { const id = addV(grid[0][j]); cap[ia][ib] = id; gi[0][j] = id; });
  // Vnitřek čepičky: 2D souřadnice v kruhu (okraj = úhly sloupců), vyhlazené.
  const U = [], W = [];
  for (let a = 0; a <= M; a++) {
    U.push(new Float64Array(M + 1)); W.push(new Float64Array(M + 1));
    for (let b = 0; b <= M; b++) {
      const x = (2 * a) / M - 1, z = (2 * b) / M - 1;
      U[a][b] = x * Math.sqrt(1 - (z * z) / 2); W[a][b] = z * Math.sqrt(1 - (x * x) / 2);
    }
  }
  boundary.forEach(([ia, ib], j) => { U[ia][ib] = Math.sin(theta[j]); W[ia][ib] = Math.cos(theta[j]); });
  for (let it = 0; it < 200; it++) {
    for (let a = 1; a < M; a++) for (let b = 1; b < M; b++) {
      U[a][b] = (U[a - 1][b] + U[a + 1][b] + U[a][b - 1] + U[a][b + 1]) / 4;
      W[a][b] = (W[a - 1][b] + W[a + 1][b] + W[a][b - 1] + W[a][b + 1]) / 4;
    }
  }
  for (let a = 1; a < M; a++) for (let b = 1; b < M; b++) {
    const rho = Math.min(1, Math.hypot(U[a][b], W[a][b])), th = Math.atan2(U[a][b], W[a][b]);
    const e = e0 + (Math.PI / 2 - e0) * (1 - rho);
    cap[a][b] = addV(traceIn(f, C, [Math.cos(e) * Math.sin(th), Math.sin(e), Math.cos(e) * Math.cos(th)]));
  }
  for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) Fc.push([cap[a][b], cap[a + 1][b], cap[a + 1][b + 1], cap[a][b + 1]]);
  // Pás kolem hlavy a krku.
  for (let r = 1; r < R; r++) { gi.push(new Array(N)); for (let j = 0; j < N; j++) gi[r][j] = addV(grid[r][j]); }
  const col = (j) => ((j % N) + N) % N;
  const inRect = (P, r, j) => { // je buňka (r, j) uvnitř záplaty?
    const c = j > H ? j - N : j;
    return r >= P.r0 && r < P.r1 && c >= P.c0 && c < P.c1;
  };
  const eyeL = TP.eye, eyeR = { ...TP.eye, c0: -TP.eye.c1, c1: -TP.eye.c0 };
  const patches = [eyeL, eyeR, TP.mouth];
  for (let r = 0; r < R - 1; r++) for (let j = 0; j < N; j++) {
    if (patches.some((P) => inRect(P, r, j))) continue;
    Fc.push([gi[r][j], gi[r + 1][j], gi[r + 1][col(j + 1)], gi[r][col(j + 1)]]);
  }
  const unused = new Set();
  for (const P of patches) for (let r = P.r0 + 1; r < P.r1; r++) for (let c = P.c0 + 1; c < P.c1; c++) unused.add(gi[r][col(c)]);

  // ---------- Záplaty s kruhy hran ----------
  const groups = {};
  /** Obvod záplaty: začíná ve středu strany c0 a jde nahoru, přes horní stranu, dolů… */
  const loopOf = (P) => {
    const mid = (P.r0 + P.r1) / 2, out = [];
    for (let r = mid; r > P.r0; r--) out.push([r, P.c0]);
    for (let c = P.c0; c < P.c1; c++) out.push([P.r0, c]);
    for (let r = P.r0; r < P.r1; r++) out.push([r, P.c1]);
    for (let c = P.c1; c > P.c0; c--) out.push([P.r1, c]);
    for (let r = P.r1; r > mid; r--) out.push([r, P.c0]);
    return out.map(([r, c]) => gi[r][col(c)]);
  };
  /** Vnitřní křivka: horní řetěz (včetně koutků) a dolní řetěz podle funkcí upper(t), lower(t), t: c0 → c1. */
  const innerLoop = (P, upper, lower) => {
    const w = P.c1 - P.c0, h = P.r1 - P.r0, nu = w + h + 1, nl = w + h - 1, out = [];
    for (let i = 0; i < nu; i++) out.push(upper(i / (nu - 1)));
    for (let i = 1; i <= nl; i++) out.push(lower(1 - i / (nl + 1)));
    return out;
  };
  const ringFaces = (A, Bi) => { for (let i = 0; i < A.length; i++) { const k = (i + 1) % A.length; Fc.push([A[i], Bi[i], Bi[k], A[k]]); } };
  // Vrcholy, které se na povrch promítají paprskem zepředu (kolem úst, kde je
  // mezi rty rýha a gradient by je přehazoval z rtu na ret).
  const frontProj = new Set();
  const projFront = (p) => traceIn(f, [p[0], p[1], p[2] - 40], [0, 0, 1], 80);
  const fillRings = (outer, inner, K, front = false) => {
    let prev = outer;
    const rings = [];
    for (let k = 1; k <= K; k++) {
      const t = k / (K + 1);
      const ring = outer.map((id, i) => {
        const q = lerp3(V[id], V[inner[i]], t), v = addV(front ? projFront(q) : project(f, q));
        if (front) frontProj.add(v);
        return v;
      });
      ringFaces(prev, ring); prev = ring; rings.push(ring);
    }
    ringFaces(prev, inner);
    return rings;
  };

  // Oči: okraj víček na oční kouli, uvnitř ještě tloušťka víčka.
  F.eyes.forEach((e, ei) => {
    const P = patches[ei];
    // c0 je u levého oka vnitřní koutek, u pravého vnější.
    const medialFirst = P.c0 >= 0;
    const lid = (top) => (t) => {
      const u = medialFirst ? t : 1 - t; // 0 vnitřní koutek → 1 vnější
      const x = lerp(e.en[0], e.ex[0], u), yb = lerp(e.en[1], e.ex[1], u);
      const peak = top ? 0.42 : 0.6, w = u < peak ? 0.5 * u / peak : 0.5 + 0.5 * (u - peak) / (1 - peak);
      const amp = top ? e.up - lerp(e.en[1], e.ex[1], peak) : e.lo - lerp(e.en[1], e.ex[1], peak);
      const y = yb + amp * Math.sin(Math.PI * w);
      const rm = e.r + 1.0, dx = x - e.E[0], dy = y - e.E[1];
      const z = Math.max(e.E[2] + Math.sqrt(Math.max(0, rm * rm - dx * dx - dy * dy)), lerp(e.en[2], e.ex[2], u));
      return [x, y, z];
    };
    const margin = innerLoop(P, lid(true), lid(false)).map((p) => addV(p, true));
    const rings = fillRings(loopOf(P), margin, P.rings);
    // Vnitřní hrana víčka: 1,5 mm směrem ke středu oka.
    const inner = margin.map((id) => {
      const p = V[id], d = [e.E[0] - p[0], e.E[1] - p[1], e.E[2] - p[2]], l = len(...d);
      return addV([p[0] + (d[0] / l) * 1.5, p[1] + (d[1] / l) * 1.5, p[2] + (d[2] / l) * 1.5], true);
    });
    ringFaces(margin, inner);
    groups[`oko_${e.s > 0 ? 'L' : 'R'}`] = { rings, margin, inner };
  });

  // Ústa: štěrbina mezi rty, kolem ní kruhy, dovnitř ústní vak.
  {
    const P = TP.mouth, mw = F.mouth.halfW, y0 = F.mouth.y;
    const front = (x, y) => traceIn(f.base, [x, y, 0], [0, 0, 1], 260); // povrch bez rtů
    // Štěrbina z masky: souměrná (průměr levé a pravé strany) a vyhlazená,
    // ale s obloučkem uprostřed (horní ret tvoří luk).
    let gr = null;
    if (f.groove && f.groove.length > 5) {
      const n = 41, ys = new Float64Array(n), cnt = new Float64Array(n);
      for (const [x, y] of f.groove) {
        const t = Math.min(1, Math.abs(x) / mw), i = Math.round(t * (n - 1));
        ys[i] += y; cnt[i]++;
      }
      // Prázdná místa dopočítat z okolí, pak vyhladit.
      let last = -1;
      for (let i = 0; i < n; i++) if (cnt[i]) { ys[i] /= cnt[i]; if (last < 0) for (let k = 0; k < i; k++) ys[k] = ys[i]; else for (let k = last + 1; k < i; k++) ys[k] = lerp(ys[last], ys[i], (k - last) / (i - last)); last = i; }
      for (let k = last + 1; k < n; k++) ys[k] = ys[last];
      for (let pass = 0; pass < 10; pass++) for (let i = 1; i < n - 1; i++) ys[i] = 0.25 * ys[i - 1] + 0.5 * ys[i] + 0.25 * ys[i + 1];
      gr = ys;
    }
    const grooveY = (x) => {
      const t = Math.min(1, Math.abs(x) / mw) * (gr.length - 1), i = Math.min(gr.length - 2, Math.floor(t));
      return lerp(gr[i], gr[i + 1], t - i);
    };
    const lipLine = (dy) => (t) => {
      const x = lerp(-mw, mw, t), q = Math.abs(x) / mw;
      if (gr) {
        const y = grooveY(x) + dy;
        return [x, y, traceIn(f, [x, y, 0], [0, 0, 1], 260)[2] - 0.3];
      }
      const y = y0 + 0.5 * q * q - 0.8 * Math.exp(-((x / 6) ** 2)) + dy;
      const s = front(x, y);
      return [x, y, s[2] - lerp(1.0, 2.5, q * q)];
    };
    const line = innerLoop(P, lipLine(gr ? 0.1 : 0.25), lipLine(gr ? -0.1 : -0.25)).map((p) => addV(p, true));
    const rings = fillRings(loopOf(P), line, P.rings, true);
    // Ústní vak: horní řetěz nahoru a dozadu, dolní dolů a dozadu.
    const w = P.c1 - P.c0, h = P.r1 - P.r0, nu = w + h + 1;
    let prev = line;
    for (const [dy, dz] of P.bag) {
      const ring = prev.map((id, i) => {
        const p = V[line[i]], q = Math.abs(p[0]) / mw, sh = Math.sqrt(Math.max(0, 1 - q * q));
        const sg = i < nu ? (i === 0 || i === nu - 1 ? 0 : 1) : -1;
        return addV([p[0] * (1 - dz / 80), p[1] + sg * dy * sh, p[2] - dz], true);
      });
      ringFaces(prev, ring);
      prev = ring;
    }
    // Uzavření vaku: příčky mezi horním a dolním řetězem.
    const up = prev.slice(0, nu), lo = prev.slice(nu).reverse(); // lo: od koutku c0 ke c1
    Fc.push([up[0], lo[0], up[1]]);
    for (let i = 1; i < nu - 2; i++) Fc.push([up[i], lo[i - 1], lo[i], up[i + 1]]);
    Fc.push([up[nu - 2], lo[nu - 3], up[nu - 1]]);
    groups.usta = { rings, line };
  }

  // ---------- Vyhlazení (po povrchu) ----------
  const nb = V.map(() => new Set());
  for (const fc of Fc) for (let i = 0; i < fc.length; i++) { const a = fc[i], b = fc[(i + 1) % fc.length]; nb[a].add(b); nb[b].add(a); }
  const bottom = new Set(gi[R - 1]);
  for (let it = 0; it < 10; it++) {
    const next = V.map((p) => p.slice());
    for (let i = 0; i < V.length; i++) {
      if (pinned[i] || unused.has(i) || !nb[i].size) continue;
      const p = V[i];
      let ax = 0, ay = 0, az = 0;
      for (const k of nb[i]) { ax += V[k][0]; ay += V[k][1]; az += V[k][2]; }
      const c = nb[i].size;
      const lx = ax / c - p[0], ly = ay / c - p[1], lz = az / c - p[2];
      const g = gradient(f, p[0], p[1], p[2]), dn = lx * g[0] + ly * g[1] + lz * g[2];
      let q = [p[0] + 0.5 * (lx - dn * g[0]), p[1] + 0.5 * (ly - dn * g[1]), p[2] + 0.5 * (lz - dn * g[2])];
      if (bottom.has(i)) q[1] = p[1];
      q = frontProj.has(i) ? projFront(q) : project(f, q, 2);
      if (bottom.has(i)) q[1] = p[1];
      next[i] = q;
    }
    for (let i = 0; i < V.length; i++) V[i] = next[i];
  }

  // ---------- Odstranění nepoužitých vrcholů ----------
  const remap = new Int32Array(V.length).fill(-1), positions = [];
  for (const fc of Fc) for (const i of fc) if (remap[i] < 0) { remap[i] = positions.length; positions.push(V[i]); }
  const faces = Fc.map((fc) => fc.map((i) => remap[i]));
  const mapIds = (a) => a.map((i) => remap[i]);
  const outGroups = {};
  for (const [k, g] of Object.entries(groups)) outGroups[k] = Object.fromEntries(Object.entries(g).map(([n, v]) => [n, Array.isArray(v[0]) ? v.map(mapIds) : mapIds(v)]));
  outGroups.krk_spodek = mapIds(gi[R - 1]);

  // Orientace ploch: nejdřív jednotná (sousední plochy mají společnou hranu
  // opačně), pak celá síť ven od středu hlavy.
  orient(faces);
  let vote = 0;
  for (let i = 0; i < faces.length; i += 7) {
    const fc = faces[i], a = positions[fc[0]], b = positions[fc[1]], c = positions[fc[2]];
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const ax = a[1] > C[1] ? [a[0] - C[0], a[1] - C[1], a[2] - C[2]] : [a[0], 0, a[2] - F.neck.zAt(a[1])];
    vote += Math.sign(n[0] * ax[0] + n[1] * ax[1] + n[2] * ax[2]);
  }
  if (vote < 0) for (const fc of faces) fc.reverse();

  return {
    positions, faces, pegs, groups: outGroups,
    eyes: F.eyes.map((e) => ({ side: e.s > 0 ? 'L' : 'R', center: e.E, r: e.r })),
    neck: { a: F.neck.a, b: F.neck.b, yTop: F.neck.yTop, yBot: F.neck.yBot, zTop: F.neck.zTop, zBot: F.neck.zAt(F.neck.yBot) }, size: F.size,
  };
}

/** Sjednotí orientaci ploch (průchod do šířky přes společné hrany). */
function orient(faces) {
  const edgeMap = new Map(), key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  faces.forEach((fc, fi) => fc.forEach((a, i) => {
    const k = key(a, fc[(i + 1) % fc.length]);
    if (!edgeMap.has(k)) edgeMap.set(k, []);
    edgeMap.get(k).push(fi);
  }));
  const done = new Uint8Array(faces.length);
  const dirOf = (fc, a, b) => { for (let i = 0; i < fc.length; i++) if (fc[i] === a && fc[(i + 1) % fc.length] === b) return 1; return -1; };
  for (let s = 0; s < faces.length; s++) {
    if (done[s]) continue;
    done[s] = 1;
    const queue = [s];
    while (queue.length) {
      const fi = queue.pop(), fc = faces[fi];
      for (let i = 0; i < fc.length; i++) {
        const a = fc[i], b = fc[(i + 1) % fc.length];
        for (const gj of edgeMap.get(key(a, b))) {
          if (done[gj]) continue;
          // Soused musí mít hranu a→b obráceně (b→a).
          if (dirOf(faces[gj], a, b) === 1) faces[gj].reverse();
          done[gj] = 1;
          queue.push(gj);
        }
      }
    }
  }
}
