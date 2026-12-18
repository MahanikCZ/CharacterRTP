// Hlava z modelu GNM Head (Google, licence Apache 2.0) napasovaná na lebku.
//
// GNM je statistický model hlavy ze skenů skutečných lidí: tvar =
// průměrná hlava podle pohlaví a populace + lineární kombinace 170 složek
// identity, mimika = dalších 383 lokálních tvarů (oči, ústa, jazyk).
// Data připravuje tools/face/gnm/build_asset.py (src/assets/gnm_head.bin).
//
// Napasování: z lebky vezmeme kolíky tloušťky tkání (placePegs) a cíle
// pro oči, špičku nosu a koutky úst (featureRules). Pak střídavě
// 1) sesadíme hlavu s lebkou (otočení, měřítko, posun),
// 2) najdeme složky identity tak, aby kůže ležela v hloubce kolíků,
//    s tlumením k průměrné hlavě (aby tvář zůstala uvěřitelná).

import { placePegs, featureRules } from './face.js';

let D = null;

/** Rozbalí gnm_head.bin: [uint32 délka hlavičky][JSON hlavička][bloky]. */
export function setGnmData(buffer) {
  const dv = new DataView(buffer);
  const hl = dv.getUint32(0, true);
  const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, hl)));
  const base = 4 + hl;
  const T = { float32: Float32Array, uint32: Uint32Array, int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array };
  const get = (n) => { const h = hdr[n]; return new T[h.dtype](buffer, base + h.off, h.len); };
  const meta = hdr.meta, V = meta.vertices;
  D = {
    V, meta, hdr,
    quads: get('quads'), quadGroup: get('quad_group'), vflags: get('vflags'),
    template: get('template'), toothId: get('tooth_id'), classBase: get('class_base'), classScale: hdr.class_base.scale,
    gender: hdr.class_base.gender, ethnicity: hdr.class_base.ethnicity,
    idBasis: get('id_basis'), idScale: get('id_scale'), idSigma: get('id_sigma'),
    dirs: Object.fromEntries(Object.keys(hdr).filter((k) => k.startsWith('dir_')).map((k) => [k.slice(4), get(k)])),
    exIdx: get('ex_idx'), exVal: get('ex_val'), exStart: get('ex_start'), exScale: get('ex_scale'),
    presets: get('presets'), presetNames: hdr.presets.names,
  };
  D.NH = D.idScale.length;
  D.NE = D.exScale.length;
  // Trojúhelníky vnější kůže (pro paprsky kolíků) a skupiny vrcholů.
  const ext = [];
  for (let q = 0; q < D.quads.length / 4; q++) {
    const f = [0, 1, 2, 3].map((k) => D.quads[4 * q + k]);
    if (f.every((i) => D.vflags[i] & 1)) ext.push(f[0], f[1], f[2], f[0], f[2], f[3]);
  }
  D.extTris = Uint32Array.from(ext);
  const sel = (bit) => { const r = []; for (let i = 0; i < V; i++) if (D.vflags[i] & bit) r.push(i); return r; };
  // vrcholy dutiny úst (zuby, dásně, jazyk) – posunou se k zubům lebky
  const mouth = new Set();
  for (let q = 0; q < D.quadGroup.length; q++) if (D.quadGroup[q] >= 5) for (let k = 0; k < 4; k++) mouth.add(D.quads[4 * q + k]);
  D.mouth = [...mouth];
  D.nose = sel(2); D.lips = sel(4); D.eyeL = sel(8); D.eyeR = sel(16);
  return D;
}
export const gnmReady = () => D !== null;
export const gnmPresetNames = () => (D ? D.presetNames : []);

const POP_ETH = { eu: 'WHITE', af: 'BLACK', ea: 'ASIAN' };

/** Průměrná hlava pro pohlaví 0–1 (plynule) a etnikum → Float64Array V*3 (mm). */
function baseMesh(sex, eth) {
  const e = Math.max(0, D.ethnicity.indexOf(eth));
  const V3 = D.V * 3, out = new Float64Array(V3);
  const f = (gi) => (D.gender.indexOf(gi) * D.ethnicity.length + e) * V3;
  const oF = f('FEMALE'), oM = f('MALE'), s = D.classScale, w = Math.min(1, Math.max(0, sex));
  for (let i = 0; i < V3; i++) out[i] = D.template[i] + s * ((1 - w) * D.classBase[oF + i] + w * D.classBase[oM + i]);
  return out;
}

/** Přičte k síti složky identity x (surové jednotky GNM). */
function addIdentity(P, x, k = 1) {
  const V3 = D.V * 3;
  for (let c = 0; c < D.NH; c++) {
    const a = x[c] * k * D.idScale[c];
    if (Math.abs(a) < 1e-9) continue;
    const off = c * V3;
    for (let i = 0; i < V3; i++) P[i] += a * D.idBasis[off + i];
  }
}

/** Posuny vrcholů pro vektor mimiky (383 složek) → Float32Array V*3 (mm). */
export function expressionDelta(ex) {
  const out = new Float32Array(D.V * 3);
  for (let c = 0; c < D.NE; c++) {
    const a = ex[c] * D.exScale[c];
    if (Math.abs(a) < 1e-9) continue;
    for (let j = D.exStart[c]; j < D.exStart[c + 1]; j++) {
      const v = D.exIdx[j] * 3;
      out[v] += a * D.exVal[3 * j]; out[v + 1] += a * D.exVal[3 * j + 1]; out[v + 2] += a * D.exVal[3 * j + 2];
    }
  }
  return out;
}
export const presetVector = (i) => D.presets.subarray(i * D.NE, (i + 1) * D.NE);

// ---------- malá lineární algebra ----------
function solveSPD(A, b, n) { // Cholesky, A n×n (Float64Array řádkově)
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i * n + j];
    for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}

/** Podobnostní transformace Y ≈ s·R·X + t (Hornova metoda s kvaterniony). */
function similarity(X, Y, w) {
  let W = 0; const mx = [0, 0, 0], my = [0, 0, 0];
  for (let i = 0; i < X.length; i++) { W += w[i]; for (let k = 0; k < 3; k++) { mx[k] += w[i] * X[i][k]; my[k] += w[i] * Y[i][k]; } }
  for (let k = 0; k < 3; k++) { mx[k] /= W; my[k] /= W; }
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let vx = 0;
  for (let i = 0; i < X.length; i++) {
    const a = [0, 1, 2].map((k) => X[i][k] - mx[k]), b = [0, 1, 2].map((k) => Y[i][k] - my[k]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += w[i] * a[r] * b[c];
    vx += w[i] * (a[0] ** 2 + a[1] ** 2 + a[2] ** 2);
  }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
  ];
  const q = topEigen4(N);
  const [a, b, c, d] = q;
  const R = [
    [a * a + b * b - c * c - d * d, 2 * (b * c - a * d), 2 * (b * d + a * c)],
    [2 * (b * c + a * d), a * a - b * b + c * c - d * d, 2 * (c * d - a * b)],
    [2 * (b * d - a * c), 2 * (c * d + a * b), a * a - b * b - c * c + d * d],
  ];
  let tr = 0; // stopa(Rᵀ·S) pro měřítko
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) tr += R[k][r] * S[r][k];
  const s = tr / vx;
  const t = [0, 1, 2].map((k) => my[k] - s * (R[k][0] * mx[0] + R[k][1] * mx[1] + R[k][2] * mx[2]));
  return { s, R, t };
}
function topEigen4(N) { // Jacobi
  const A = N.map((r) => r.slice()), Vm = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += A[p][q] ** 2;
    if (off < 1e-18) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(A[p][q]) < 1e-20) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 4; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = Vm[k][p], vkq = Vm[k][q]; Vm[k][p] = c * vkp - s * vkq; Vm[k][q] = s * vkp + c * vkq; }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (A[i][i] > A[best][best]) best = i;
  return [0, 1, 2, 3].map((k) => Vm[k][best]);
}
const xf = (T, p) => [0, 1, 2].map((k) => T.s * (T.R[k][0] * p[0] + T.R[k][1] * p[1] + T.R[k][2] * p[2]) + T.t[k]);
const xfInv = (T, p) => { const q = [p[0] - T.t[0], p[1] - T.t[1], p[2] - T.t[2]]; return [0, 1, 2].map((k) => (T.R[0][k] * q[0] + T.R[1][k] * q[1] + T.R[2][k] * q[2]) / T.s); };

// ---------- pomocné dotazy na síť ----------
const vtx = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
const meanOf = (P, ids) => { const m = [0, 0, 0]; for (const i of ids) for (let k = 0; k < 3; k++) m[k] += P[3 * i + k]; return m.map((v) => v / ids.length); };
function landmarks(P) {
  let eL = meanOf(P, D.eyeL), eR = meanOf(P, D.eyeR);
  if (eL[0] < eR[0]) [eL, eR] = [eR, eL];
  let prn = D.nose[0]; for (const i of D.nose) if (P[3 * i + 2] > P[3 * prn + 2]) prn = i;
  let cl = D.lips[0], cr = D.lips[0];
  for (const i of D.lips) { if (P[3 * i] > P[3 * cl]) cl = i; if (P[3 * i] < P[3 * cr]) cr = i; }
  return { eL, eR, prn, cl, cr };
}
/** Paprsek z bodu o ve směru d na vnější kůži (jen plochy obrácené ven). */
function rayHit(W, o, d) {
  const T = D.extTris; let best = null;
  for (let j = 0; j < T.length; j += 3) {
    const a = 3 * T[j], b = 3 * T[j + 1], c = 3 * T[j + 2];
    const e1 = [W[b] - W[a], W[b + 1] - W[a + 1], W[b + 2] - W[a + 2]], e2 = [W[c] - W[a], W[c + 1] - W[a + 1], W[c + 2] - W[a + 2]];
    const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2] <= 0) continue;
    const pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2]; if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det, tv = [o[0] - W[a], o[1] - W[a + 1], o[2] - W[a + 2]];
    const u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) * inv; if (u < 0 || u > 1) continue;
    const qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
    const v = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) * inv; if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * inv;
    if (t > -25 && t < 60 && (!best || Math.abs(t) < Math.abs(best.t))) best = { t, ids: [T[j], T[j + 1], T[j + 2]], bc: [1 - u - v, u, v] };
  }
  return best;
}
const transformAll = (P, T) => { const W = new Float64Array(P.length); for (let i = 0; i < P.length; i += 3) { const q = xf(T, [P[i], P[i + 1], P[i + 2]]); W[i] = q[0]; W[i + 1] = q[1]; W[i + 2] = q[2]; } return W; };

/**
 * Hlava napasovaná na lebku.
 * G: geometrie lebky (skullGeometry), opts: { sex, age, bmi, pop, eth, lam, features: {nos, vacky, vicka, rty, age} }
 * Vrací { positions: Float32Array V*3 (mm, souřadnice lebky), xf, residual, hits, pegs }.
 */
let lastFit = null; // poslední napasování (posuvníky rysů pak nemusí pasovat znovu)
export function fitGnmHead(G, opts) {
  const fitKey = JSON.stringify([G.lm, opts.sex, opts.age, opts.bmi, opts.pop, opts.eth, opts.lam, opts.iters]);
  if (lastFit?.key !== fitKey) lastFit = { key: fitKey, ...fitCore(G, opts) };
  const { P0, T, residual, hits, eth, pegs, incisal } = lastFit;
  const P = P0.slice();
  // Úpravy rysů (posuvníky): přičtou se k napasované hlavě.
  for (const [k, v] of Object.entries(opts.features ?? {})) if (v && D.dirs[k]) addIdentity(P, D.dirs[k], v);
  const W = transformAll(P, T);
  // Zuby k zubům lebky: hrana horních řezáků (střed dvou středních) na hranu řezáků lebky, nejvýš o 4 mm.
  const tips = [11, 21].map((n) => { let best = -1; for (let i = 0; i < D.V; i++) if (D.toothId[i] === n && (best < 0 || W[3 * i + 1] < W[3 * best + 1])) best = i; return vtx(W, best); });
  let off = [0, 1, 2].map((k) => incisal[k] - (tips[0][k] + tips[1][k]) / 2);
  off[0] = 0;
  const len = Math.hypot(...off); if (len > 4) off = off.map((v) => (v * 4) / len);
  for (const i of D.mouth) for (let k = 0; k < 3; k++) W[3 * i + k] += off[k];
  return { positions: Float32Array.from(W), xf: T, residual, hits, eth, pegs, teethOffset: off };
}

function fitCore(G, opts) {
  const { sex = 1, age = 30, bmi = 23, pop = 'eu', lam = 1, iters = 8 } = opts;
  const eth = opts.eth && opts.eth !== 'auto' ? opts.eth : POP_ETH[pop] ?? 'WHITE';
  const pegs = placePegs(G, sex, age, bmi), F = featureRules(G, pegs, sex, age, bmi);
  const peg = (id) => pegs.find((p) => p.id === id && p.side === '');
  const use = pegs.filter((p) => !['mastoid', 'nasalside', 'rhinion'].includes(p.id));
  let EL = F.eyes[0].E, ER = F.eyes[1].E; if (EL[0] < ER[0]) [EL, ER] = [ER, EL];
  const PRN = F.nose.prn, MY = F.mouth.y, MW = F.mouth.halfW;

  const B0 = baseMesh(sex, eth);
  const NH = D.NH, V3 = D.V * 3, sig = D.idSigma;
  const x = new Float64Array(NH); // složky identity navíc proti průměru
  let P = B0.slice();

  // 1) první sesazení: oči, špička nosu, temeno, týl
  let L = landmarks(P);
  let top = 0, back = -1;
  for (let i = 0; i < D.V; i++) {
    if (!(D.vflags[i] & 1)) continue;
    if (P[3 * i + 1] > P[3 * top + 1]) top = i;
    if (P[3 * i + 1] > L.eL[1] - 10 && (back < 0 || P[3 * i + 2] < P[3 * back + 2])) back = i;
  }
  let T = similarity([L.eL, L.eR, vtx(P, L.prn), vtx(P, top), vtx(P, back)],
    [EL, ER, PRN, peg('vertex').tip, peg('opisthocranion').tip], [3, 3, 2, 1, 1]);

  // Průměry bází přes oční koule (cíl je střed koule).
  const basisAt = (ids, wts) => { // → Float64Array NH*3 : d(bod)/d(x_c)
    const out = new Float64Array(NH * 3);
    for (let c = 0; c < NH; c++) {
      const off = c * V3, s = D.idScale[c];
      for (let j = 0; j < ids.length; j++) for (let k = 0; k < 3; k++) out[c * 3 + k] += wts[j] * s * D.idBasis[off + 3 * ids[j] + k];
    }
    return out;
  };
  const eyeLw = D.eyeL.map(() => 1 / D.eyeL.length), eyeRw = D.eyeR.map(() => 1 / D.eyeR.length);
  let bEyeL = basisAt(D.eyeL, eyeLw), bEyeR = basisAt(D.eyeR, eyeRw);
  // levé oko GNM může ležet na záporném x
  if (meanOf(B0, D.eyeL)[0] < meanOf(B0, D.eyeR)[0]) [bEyeL, bEyeR] = [bEyeR, bEyeL];
  const eyeIdsL = meanOf(B0, D.eyeL)[0] >= meanOf(B0, D.eyeR)[0] ? D.eyeL : D.eyeR;
  const eyeIdsR = eyeIdsL === D.eyeL ? D.eyeR : D.eyeL;

  let hits = 0, residual = 0;
  for (let it = 0; it < iters; it++) {
    let W = transformAll(P, T);
    const rows = []; // { basis(NH*3), cur(3), goal(3), w }
    const pegRows = [];
    for (const p of use) {
      const h = rayHit(W, p.base, p.dir);
      if (!h || Math.abs(h.t - p.t) > 20) continue;
      const cur = [0, 1, 2].map((k) => h.ids.reduce((a, id, j) => a + h.bc[j] * W[3 * id + k], 0));
      const goal = cur.map((v, k) => v + p.dir[k] * (p.t - h.t));
      const r = { ids: h.ids, bc: h.bc, goal, w: 1 };
      rows.push(r); pegRows.push(r);
    }
    hits = pegRows.length;
    L = landmarks(W);
    rows.push({ basis: bEyeL, cur: meanOf(P, eyeIdsL), goal: EL, w: 4 }, { basis: bEyeR, cur: meanOf(P, eyeIdsR), goal: ER, w: 4 });
    rows.push({ ids: [L.prn], bc: [1], goal: PRN, w: 2 });
    for (const [vi, sx] of [[L.cl, 1], [L.cr, -1]]) { const g0 = vtx(W, vi); rows.push({ ids: [vi], bc: [1], goal: [sx * MW, MY, g0[2]], w: 1.5 }); }

    // Normální rovnice v prostoru GNM: (AᵀA + λI) Δ = Aᵀb − λ·x/σ (v jednotkách σ)
    const AtA = new Float64Array(NH * NH), Atb = new Float64Array(NH);
    for (const r of rows) {
      const bas = r.basis ?? basisAt(r.ids, r.bc);
      const cur = r.cur ?? [0, 1, 2].map((k) => r.ids.reduce((a, id, j) => a + r.bc[j] * P[3 * id + k], 0));
      const g = xfInv(T, r.goal), res = [0, 1, 2].map((k) => g[k] - cur[k]);
      const w2 = r.w * r.w;
      for (let k = 0; k < 3; k++) {
        for (let a = 0; a < NH; a++) {
          const va = bas[a * 3 + k] * sig[a];
          if (va === 0) continue;
          Atb[a] += w2 * va * res[k];
          for (let b = a; b < NH; b++) AtA[a * NH + b] += w2 * va * bas[b * 3 + k] * sig[b];
        }
      }
    }
    for (let a = 0; a < NH; a++) { for (let b = 0; b < a; b++) AtA[a * NH + b] = AtA[b * NH + a]; AtA[a * NH + a] += lam; Atb[a] -= lam * x[a] / sig[a]; }
    const dz = solveSPD(AtA, Atb, NH);
    const dx = new Float64Array(NH); for (let a = 0; a < NH; a++) { dx[a] = dz[a] * sig[a]; x[a] += dx[a]; }
    addIdentity(P, dx);

    // znovu sesadit s lebkou podle očí, nosu a zásahů kolíků
    const X = [meanOf(P, eyeIdsL), meanOf(P, eyeIdsR), vtx(P, landmarks(P).prn)], Y = [EL, ER, PRN], w = [4, 4, 2];
    for (const r of pegRows) { X.push([0, 1, 2].map((k) => r.ids.reduce((a, id, j) => a + r.bc[j] * P[3 * id + k], 0))); Y.push(r.goal); w.push(1); }
    T = similarity(X, Y, w);
    residual = 0; for (let i = 0; i < X.length; i++) { const q = xf(T, X[i]); residual += Math.hypot(q[0] - Y[i][0], q[1] - Y[i][1], q[2] - Y[i][2]); }
    residual /= X.length;
  }

  return { P0: P, T, residual, hits, eth, pegs, incisal: F.incisal };
}

/** Posuny mimiky v souřadnicích lebky (otočení a měřítko jako hlava). */
export function expressionDeltaFitted(ex, T) {
  const d = expressionDelta(ex);
  for (let i = 0; i < d.length; i += 3) {
    const p = [d[i], d[i + 1], d[i + 2]];
    for (let k = 0; k < 3; k++) d[i + k] = T.s * (T.R[k][0] * p[0] + T.R[k][1] * p[1] + T.R[k][2] * p[2]);
  }
  return d;
}

/** Topologie: čtyřúhelníky podle skupin (kůže, bělmo, rohovka, duhovka, zornice, zuby, dásně, jazyk). */
export function gnmTopology() {
  const groups = D.meta.groups.map(() => []), qidx = D.meta.groups.map(() => []);
  for (let q = 0; q < D.quadGroup.length; q++) { groups[D.quadGroup[q]].push([D.quads[4 * q], D.quads[4 * q + 1], D.quads[4 * q + 2], D.quads[4 * q + 3]]); qidx[D.quadGroup[q]].push(q); }
  return {
    groups: Object.fromEntries(D.meta.groups.map((n, i) => [n, groups[i]])),
    quadIndex: Object.fromEntries(D.meta.groups.map((n, i) => [n, qidx[i]])), // číslo čtyřúhelníku v GNM (pro UV)
    toothId: D.toothId.slice(), vflags: D.vflags.slice(),
  };
}
