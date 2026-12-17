import fs from 'fs';
import { mhModel } from './head.mjs';
import { catmullClark } from './cc.mjs';
const repo = '/home/user/characterrtp/';
const { placePegs, featureRules } = await import(repo + 'src/face/face.js');
const { setSkullData, skullGeometry } = await import(repo + 'src/bones/skull.js');
const buf = fs.readFileSync(repo + 'src/assets/skull.bin');
setSkullData(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), JSON.parse(fs.readFileSync(repo + 'src/assets/skull_landmarks.json')));
const o = JSON.parse(process.argv[2] || '{}');
const sex = o.sex ?? 1, age = o.age ?? 30, bmi = o.bmi ?? 23;
const G = skullGeometry({ sex, age: Math.max(age, 30), pop: o.pop ?? 'eu', indiv: {}, shape: {} });
const pegs = placePegs(G, sex, age, bmi), F = featureRules(G, pegs, sex, age, bmi);
const peg = (id, side = '') => pegs.find((p) => p.id === id && p.side === side);

// --- MakeHuman hlava (mm) ---
const { V: V0, groups } = mhModel(o.mhMix ? o.mhMix.map(([t, w]) => [`/tmp/mh/${t}.target`, w]) : [[`/tmp/mh/${o.mh || 'caucasian-male-young'}.target`, 1]]);
const cen = (g) => { const s = [...new Set(groups[g].flat())]; return [0, 1, 2].map((k) => s.reduce((a, i) => a + V0[i][k], 0) / s.length * 100); };
const eyeL = cen('helper-l-eye'), eyeR = cen('helper-r-eye');
const cutY = eyeL[1] / 100 - 1.7;
const Fb = groups.body.filter((f) => f.every((i) => V0[i][1] > cutY));
const helpers = ['helper-l-eye', 'helper-r-eye', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'];
const map = new Map(), P = [];
const remap = (f) => f.map((i) => { if (!map.has(i)) { map.set(i, P.length); P.push(V0[i].map((v) => v * 100)); } return map.get(i); });
const faces = Fb.map(remap); const nSkin = P.length;
const hfaces = Object.fromEntries(helpers.map((g) => [g, groups[g].map(remap)]));
const tris = faces.flatMap((f) => f.length === 4 ? [[f[0], f[1], f[2]], [f[0], f[2], f[3]]] : [f]);

// --- body na MH ---
const mid = (pred, key) => { let best = null; for (let i = 0; i < nSkin; i++) { const p = P[i]; if (Math.abs(p[0]) < 2.5 && pred(p) && (!best || key(p) > key(best))) best = p; } return best.slice(); };
const ey = eyeL[1];
const mh = { eyeL, eyeR, prn: mid((p) => p[1] < ey - 15 && p[1] > ey - 70, (p) => p[2]), pog: mid((p) => p[1] < ey - 95 && p[1] > ey - 135, (p) => p[2]), top: mid(() => true, (p) => p[1]) };
const tg = { eyeL: F.eyes[0].E, eyeR: F.eyes[1].E, prn: F.nose.prn, pog: peg('pogonion').tip, top: peg('vertex').tip };
// --- podobnost (Umeyama, bez rotace kromě měřítka a posunu) ---
const keys = Object.keys(mh), A = keys.map((k) => mh[k]), B = keys.map((k) => tg[k]);
const mean = (X) => [0, 1, 2].map((k) => X.reduce((a, p) => a + p[k], 0) / X.length);
const ma = mean(A), mb = mean(B);
// měřítko zvlášť pro šířku, výšku a hloubku (proporce hlavy se liší)
const sc3 = [0, 1, 2].map((k) => Math.sqrt(B.reduce((a, p) => a + (p[k] - mb[k]) ** 2, 0) / A.reduce((a, p) => a + (p[k] - ma[k]) ** 2, 0)));
sc3[2] = (sc3[0] + sc3[1]) / 2; // hloubka z bodů nejde spolehlivě odhadnout
const s = sc3[2];
for (const p of P) for (let k = 0; k < 3; k++) p[k] = mb[k] + (p[k] - ma[k]) * sc3[k];
for (const k of keys) mh[k] = mh[k].map((v, j) => mb[j] + (v - ma[j]) * sc3[j]);
console.log('scale', sc3.map((v) => v.toFixed(3)).join('/'), 'residuals', keys.map((k) => k + ':' + Math.hypot(...[0, 1, 2].map((j) => mh[k][j] - tg[k][j])).toFixed(1)).join(' '));

// --- paprsek na síť ---
let FACING = 1;
function ray(o, d) {
  let best = null;
  for (const [a, b, c] of tris) {
    const A = P[a], B = P[b], C = P[c];
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2]; if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det, tv = [o[0] - A[0], o[1] - A[1], o[2] - A[2]];
    const u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) * inv; if (u < 0 || u > 1) continue;
    const qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
    const v = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) * inv; if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * inv;
    const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if ((nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2]) * FACING <= 0) continue; // jen vnější kůže
    if (t > -25 && t < 60 && (!best || Math.abs(t) < Math.abs(best))) best = t;
  }
  return best;
}
// --- RBF (φ = r) + afinní ---
function solve(M, b) { const n = b.length; const A = M.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < n; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; } } return A.map((r, i) => r[n] / r[i]); }
const SIG = (o.sig ?? 30) ** 2, K = (r2) => Math.exp(-r2 / SIG);
function rbfDeform(C, D, lambda = 1) {
  const n = C.length, N = n + 4, M = Array.from({ length: N }, () => new Array(N).fill(0));
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] = K((C[i][0] - C[j][0]) ** 2 + (C[i][1] - C[j][1]) ** 2 + (C[i][2] - C[j][2]) ** 2); M[i][i] += lambda; const q = [1, ...C[i]]; for (let k = 0; k < 4; k++) { M[i][n + k] = q[k]; M[n + k][i] = q[k]; } }
  const W = [0, 1, 2].map((k) => solve(M, [...D.map((d) => d[k]), 0, 0, 0, 0]));
  return (p) => { const out = p.slice(); for (let k = 0; k < 3; k++) { const w = W[k]; let v = w[n] + w[n + 1] * p[0] + w[n + 2] * p[1] + w[n + 3] * p[2]; for (let i = 0; i < n; i++) v += w[i] * K((p[0] - C[i][0]) ** 2 + (p[1] - C[i][1]) ** 2 + (p[2] - C[i][2]) ** 2); out[k] += v; } return out; };
}
const bottom = []; for (let i = 0; i < nSkin; i++) if (P[i][1] < (cutY * 100 - ma[1]) * sc3[1] + mb[1] + 6) bottom.push(i);
for (let it = 0; it < (o.iters ?? 3); it++) {
  const C = [], D = [];
  for (const p of pegs) {
    if (['rhinion', 'mastoid', 'nasalside', 'labsup', 'labinf', 'midphiltrum'].includes(p.id)) continue;
    const t = ray(p.base, p.dir); if (t == null) continue;
    if (Math.abs(p.t - t) > 18) continue; // nesmyslný zásah (ucho, ústa)
    const h = p.base.map((v, k) => v + p.dir[k] * t);
    C.push(h); D.push(p.tip.map((v, k) => v - h[k]));
    if (it === 0 && o.dbg) console.log(p.id, p.side, 't', t.toFixed(1), 'skin', p.t.toFixed(1), 'move', (p.t - t).toFixed(1));
  }
  // rysy: oči, špička nosu, podnosí, ústa
  // Oči i s víčky se posouvají vcelku.
  for (const [a, b] of [[mh.eyeL, tg.eyeL], [mh.eyeR, tg.eyeR]]) {
    const d = b.map((v, k) => v - a[k]);
    C.push(a.slice()); D.push(d);
    let cnt = 0;
    for (let i = 0; i < nSkin && cnt < 400; i++) { const p = P[i]; const r = Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]); if (r > 14 && r < 19 && p[2] > a[2] && (i % 5 === 0)) { C.push(p.slice()); D.push(d); cnt++; } }
  }
  // Nos se posouvá celý (tvar z modelu, poloha špičky z lebky).
  const dn = tg.prn.map((v, k) => (v - mh.prn[k]) * (o.noseK ?? 1));
  const nosePts = [];
  for (let i = 0; i < nSkin; i++) { const p = P[i]; const r = Math.hypot((p[0] - mh.prn[0]) / 18, (p[1] - mh.prn[1] + 3) / 14, (p[2] - mh.prn[2]) / 16); if (r < 1 && p[2] > mh.prn[2] - 22) nosePts.push(i); }
  for (let j = 0; j < nosePts.length; j += Math.max(1, Math.floor(nosePts.length / 10))) { C.push(P[nosePts[j]].slice()); D.push(dn); }
  C.push(mh.prn.slice()); D.push(dn);
  // krk dole drží
  for (let j = 0; j < bottom.length; j += Math.ceil(bottom.length / 16)) { C.push(P[bottom[j]].slice()); D.push([0, 0, 0]); }
  const f = rbfDeform(C, D, o.lam ?? 0.05);
  const md = Math.max(...D.map((d) => Math.hypot(...d)));
  for (let i = 0; i < P.length; i++) P[i] = f(P[i]);
  for (const k of keys) mh[k] = f(mh[k]);
  console.log('iter', it, 'constraints', C.length, 'max move', md.toFixed(1));
}
// Oční koule: koule proložená pomocnou koulí modelu (víčka k ní sedí), poloměr 0,77×.
function sphereFit(Fh) {
  const pts = [...new Set(Fh.flat())].map((i) => P[i]);
  const A = pts.map(([x, y, z]) => [2 * x, 2 * y, 2 * z, 1]), b = pts.map(([x, y, z]) => x * x + y * y + z * z);
  const M = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => A.reduce((s, r) => s + r[i] * r[j], 0)));
  const x = solve(M, [0, 1, 2, 3].map((i) => A.reduce((s, r, k) => s + r[i] * b[k], 0)));
  const c = x.slice(0, 3), R = Math.sqrt(x[3] + c[0] ** 2 + c[1] ** 2 + c[2] ** 2);
  return { side: c[0] > 0 ? 'L' : 'R', center: c, r: R * 0.77 };
}
let skinP = P.slice(0, nSkin), skinQ = faces;
for (let l = 0; l < (o.subdiv ?? 1); l++) ({ P: skinP, Q: skinQ } = catmullClark(skinP, skinQ));
const off = skinP.length - nSkin;
const allP = [...skinP, ...P.slice(nSkin)];
const hf = Object.values(hfaces).flatMap((F) => F.map((f) => f.map((i) => i + off)));
if (o.mask) {
  const { loadMask, faceHeightmap } = await import('./xfer.mjs');
  const eyesF = ['l', 'r'].map((sd) => sphereFit(hfaces[`helper-${sd}-eye`]));
  const hm = faceHeightmap(skinP, skinQ, eyesF[0].center[1], eyesF[0].center[2]);
  const m = loadMask(o.mask);
  const { transferMask } = await import('./xfer.mjs');
  const ids = JSON.parse(fs.readFileSync('/tmp/mhw/lmids.json'));
  const lm = Object.fromEntries(Object.entries(ids).map(([k, i]) => [k, skinP[map.get(i)].slice(0, 2)]));
  lm.eyeL = eyesF[0].center.slice(0, 2); lm.eyeR = eyesF[1].center.slice(0, 2);
  const r = transferMask(skinP, skinQ, m, eyesF[0].center[1], eyesF[0].center[2], { ...o, lm });
  console.log('k', r.M.k.toFixed(3), 'mask', JSON.stringify(r.M.a), 'head', JSON.stringify(r.M.b));
  console.log('MH lm', JSON.stringify(Object.fromEntries(Object.entries(hm.lm).filter(([k]) => k !== 'groove').map(([k, v]) => [k, v.map((x) => +x.toFixed(1))]))));
}
console.log('subdiv verts', skinP.length, 'quads', skinQ.length);
const out = { positions: allP, faces: [...skinQ, ...(o.helpers ? hf : [])], pegs: o.pegs ? pegs : [], eyes: ['l', 'r'].map((sd) => sphereFit(hfaces[`helper-${sd}-eye`])), neck: {} };
const unusedOut = { positions: P, faces: [...tris, ...Object.values(hfaces).flatMap((F) => F.flatMap((f) => f.length === 4 ? [[f[0], f[1], f[2]], [f[0], f[2], f[3]]] : [f]))], pegs: o.pegs ? pegs : [], eyes: [], neck: {} };
fs.writeFileSync(o.out || '/tmp/viz/face.json', JSON.stringify(out));
