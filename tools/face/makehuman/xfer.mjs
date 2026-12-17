// Přenos tvaru nosu a úst z Radkovy masky na hlavu MakeHuman.
import fs from 'fs';
import { rasterize, blur, landmarks, N } from '/home/user/characterrtp/tools/face/heightmap-lib.mjs';
const repo = '/home/user/characterrtp/';
const { unpackMask } = await import(repo + 'src/face/mask.js');

export function loadMask(name, dir = '/tmp/fm') {
  const MJ = JSON.parse(fs.readFileSync(dir + '/face_masks.json')), MB = fs.readFileSync(dir + '/face_masks.bin');
  const m = MJ.masks.find((m) => m.name === name);
  return unpackMask(m, new Uint16Array(MB.buffer.slice(MB.byteOffset + m.offset, MB.byteOffset + m.offset + m.n * m.n * 2)));
}
/** Výšková mapa hlavy zepředu + body (mm). */
export function faceHeightmap(P, Q, eyeY, eyeZ) {
  const keep = (p) => Math.abs(p[0]) < 66 && p[1] < eyeY + 45 && p[1] > eyeY - 125 && p[2] > eyeZ - 25;
  const tri = [];
  for (const f of Q) { const ok = f.every((i) => keep(P[i])); if (!ok) continue; tri.push([f[0], f[1], f[2]], [f[0], f[2], f[3]]); }
  const used = [...new Set(tri.flat())], map = new Map(used.map((i, k) => [i, k]));
  const pos = new Float32Array(used.length * 3); used.forEach((i, k) => { pos[3 * k] = P[i][0] / 1000; pos[3 * k + 1] = P[i][1] / 1000; pos[3 * k + 2] = P[i][2] / 1000; });
  const idx = new Uint32Array(tri.flat().map((i) => map.get(i)));
  const { H, x0, y0, st } = rasterize({ prims: [{ pos, idx }] });
  const L = landmarks(blur(H, 0.8 / st), st);
  const toMm = (p) => [x0 + p[0] * st, y0 + p[1] * st];
  const lm = Object.fromEntries(Object.entries(L).map(([k, p]) => [k, k === 'groove' ? p.map(toMm) : toMm(p)]));
  return { n: N, x0, y0, step: st, H, lm };
}
const smooth = (t) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };
function sample(m, x, y) {
  const fx = (x - m.x0) / m.step, fy = (y - m.y0) / m.step, i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= m.n - 1 || j >= m.n - 1) return NaN;
  const u = fx - i, v = fy - j, H = m.H, n = m.n;
  return (H[j * n + i] * (1 - u) + H[j * n + i + 1] * u) * (1 - v) + (H[(j + 1) * n + i] * (1 - u) + H[(j + 1) * n + i + 1] * u) * v;
}
/** Mapování masky do souřadnic hlavy: svisle podle n, prn, sn, st; střed x mezi koutky a křídly. */
export function maskToHead(m, hm) {
  const xm = (m.lm.chL[0] + m.lm.chR[0] + m.lm.alL[0] + m.lm.alR[0]) / 4;
  const xh = (hm.lm.chL[0] + hm.lm.chR[0] + hm.lm.alL[0] + hm.lm.alR[0]) / 4;
  const keys = ['n', 'prn', 'sn', 'st'];
  const sy = keys.map((k) => m.lm[k][1]), dy = keys.map((k) => hm.lm[k][1]);
  const ms = sy.reduce((a, b) => a + b) / 4, md = dy.reduce((a, b) => a + b) / 4;
  const k = sy.reduce((a, v, i) => a + (v - ms) * (dy[i] - md), 0) / sy.reduce((a, v) => a + (v - ms) ** 2, 0);
  return { k, fwd: (u, v) => [xh + (u - xm) * k, md + (v - ms) * k], inv: (x, y) => [xm + (x - xh) / k, ms + (y - md) / k] };
}
export { sample, smooth };

const symLm = (lm) => {
  const xc = (lm.chL[0] + lm.chR[0] + lm.alL[0] + lm.alR[0]) / 4;
  const aL = Math.abs(lm.alL[0] - xc), aR = Math.abs(lm.alR[0] - xc);
  const ah = Math.min(aL, aR) < 0.7 * Math.max(aL, aR) ? Math.max(aL, aR) : (aL + aR) / 2;
  const ch = (Math.abs(lm.chL[0] - xc) + Math.abs(lm.chR[0] - xc)) / 2, chy = (lm.chL[1] + lm.chR[1]) / 2;
  return { xc, al: ah, aly: lm.alL[1], ch, chy, prn: lm.prn, sn: lm.sn, st: lm.st, eyeY: (lm.eyeL[1] + lm.eyeR[1]) / 2 };
};
/** Mapování masky na hlavu podle prn, sn, st a výšky očí. */
function mapping(m, hm) {
  const a = symLm(m.lm), b = symLm(hm.lm);
  const sy = [a.prn[1], a.sn[1], a.st[1], a.eyeY], dy = [b.prn[1], b.sn[1], b.st[1], b.eyeY];
  const ms = sy.reduce((s, v) => s + v) / 4, md = dy.reduce((s, v) => s + v) / 4;
  const k = sy.reduce((s, v, i) => s + (v - ms) * (dy[i] - md), 0) / sy.reduce((s, v) => s + (v - ms) ** 2, 0);
  return { a, b, k, fwd: (u, v) => [b.xc + (u - a.xc) * k, md + (v - ms) * k], inv: (x, y) => [a.xc + (x - b.xc) / k, ms + (y - md) / k] };
}
function gaussField(C, D, sig, lam = 0.02) {
  const n = C.length, K = (a, b) => Math.exp(-((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / (sig * sig));
  const M = C.map((a) => C.map((b) => K(a, b))); M.forEach((r, i) => (r[i] += lam));
  const solve = (b) => { const A = M.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < n; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; if (f) for (let q = c; q <= n; q++) A[r][q] -= f * A[c][q]; } } return A.map((r, i) => r[n] / r[i]); };
  const W = [0, 1].map((d) => solve(D.map((v) => v[d])));
  return (p) => { let dx = 0, dy = 0; for (let i = 0; i < n; i++) { const w = K(p, C[i]); dx += W[0][i] * w; dy += W[1][i] * w; } return [dx, dy]; };
}
/** Celý přenos: P (mm, upraví se), Q čtyřúhelníky skinu, eyes pro výšku. */
export function transferMask(P, Q, m, eyeY, eyeZ, opt = {}) {
  let hm = opt.lm ? { lm: opt.lm } : faceHeightmap(P, Q, eyeY, eyeZ);
  const M = mapping(m, hm), a = M.a, b = M.b;
  // omezit posuny (chybná detekce nesmí obličej roztrhat)
  const clampD = (d) => { const l = Math.hypot(d[0], d[1]), mx = opt.maxXY ?? 7; return l > mx ? [d[0] * mx / l, d[1] * mx / l] : d; };
  const T = (u, v) => M.fwd(u, v);
  // 1) posun v rovině xy: křídla nosu a koutky na šířku z masky
  const src = [], dst = [];
  const pair = (s, d) => { src.push(s); dst.push(clampD([d[0] - s[0], d[1] - s[1]])); };
  for (const sg of [1, -1]) {
    pair([b.xc + sg * b.al, b.aly], T(a.xc + sg * a.al, a.aly));
    pair([b.xc + sg * b.ch, b.chy], T(a.xc + sg * a.ch, a.chy));
  }
  pair(b.prn, T(...a.prn)); pair(b.sn, T(...a.sn)); pair(b.st, T(...a.st));
  const cx = b.xc, cy = (b.prn[1] + b.st[1]) / 2;
  for (let t = 0; t < 16; t++) { const ang = (t / 16) * 2 * Math.PI; src.push([cx + 55 * Math.cos(ang), cy + 50 * Math.sin(ang)]); dst.push([0, 0]); }
  const fxy = gaussField(src, dst, opt.sigXY ?? 14);
  for (const p of P) { if (p[2] < eyeZ - 30) continue; const [dx, dy] = fxy(p); p[0] += dx; p[1] += dy; }
  if (!opt.z) return { M };
  // 2) výšky: rozdíl masky a hlavy v jádru (nos a ústa), od okraje harmonicky vyrovnaný
  hm = faceHeightmap(P, Q, eyeY, eyeZ);
  const n = hm.n, st = hm.step, H = hm.H;
  const L2 = symLm(hm.lm);
  const ell = (x, y, c, r) => Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1]);
  const noseE = { c: [L2.xc, (L2.eyeY + L2.sn[1]) / 2 - 4], r: [L2.al + 9, (L2.eyeY - L2.sn[1]) / 2 + 4] };
  const mouthE = { c: [L2.xc, L2.st[1] - 2], r: [L2.ch + 10, 17] };
  const rr = (x, y) => (opt.noseZ ? Math.min(ell(x, y, noseE.c, noseE.r), ell(x, y, mouthE.c, mouthE.r)) : ell(x, y, mouthE.c, mouthE.r));
  const dz = new Float32Array(n * n).fill(NaN), inside = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = hm.x0 + i * st, y = hm.y0 + j * st, k = j * n + i;
    const [u, v] = M.inv(x, y), zm = sample(m, u, v) * M.k;
    dz[k] = zm - H[k];
    inside[k] = rr(x, y) < 1 && Number.isFinite(dz[k]) ? 1 : 0;
  }
  // posun okraje → dovnitř Laplace
  const off = new Float32Array(n * n); let s = 0, c = 0;
  for (let k = 0; k < n * n; k++) if (!inside[k] && Number.isFinite(dz[k]) && rr(hm.x0 + (k % n) * st, hm.y0 + Math.floor(k / n) * st) < 1.3) { off[k] = dz[k]; s += dz[k]; c++; }
  const avg = c ? s / c : 0;
  for (let k = 0; k < n * n; k++) if (inside[k] || !Number.isFinite(dz[k])) off[k] = avg;
  for (let it = 0; it < 1500; it++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (inside[k]) off[k] = 0.25 * (off[k - 1] + off[k + 1] + off[k - n] + off[k + n]); }
  const corr = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) corr[k] = inside[k] ? dz[k] - off[k] : 0;
  const grid = (x, y) => { const fx = (x - hm.x0) / st, fy = (y - hm.y0) / st, i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0; const u = fx - i, v = fy - j; return (corr[j * n + i] * (1 - u) + corr[j * n + i + 1] * u) * (1 - v) + (corr[(j + 1) * n + i] * (1 - u) + corr[(j + 1) * n + i + 1] * u) * v; };
  // normály vrcholů
  const nrm = P.map(() => [0, 0, 0]);
  for (const f of Q) { const [A, B, C2] = [P[f[0]], P[f[1]], P[f[2]]]; const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C2[0] - A[0], C2[1] - A[1], C2[2] - A[2]]; const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; for (const i of f) for (let q = 0; q < 3; q++) nrm[i][q] += nn[q]; }
  let disp = P.map((p, i) => { const l = Math.hypot(...nrm[i]) || 1, nz = nrm[i][2] / l; if (p[2] < eyeZ - 30) return 0; const w = smooth((1 - rr(p[0], p[1])) / 0.25); return w * smooth((nz - 0.05) / 0.35) * grid(p[0], p[1]); });
  // vyhladit posun po síti (spodní strana nosu převezme posun od sousedů)
  const nb = P.map(() => new Set()); for (const f of Q) for (let q = 0; q < 4; q++) { nb[f[q]].add(f[(q + 1) % 4]); nb[f[(q + 1) % 4]].add(f[q]); }
  for (let it = 0; it < (opt.smoothIt ?? 4); it++) { const d2 = disp.slice(); for (let i = 0; i < P.length; i++) { if (!nb[i].size || P[i][2] < eyeZ - 30) continue; let a2 = 0; for (const j of nb[i]) a2 += disp[j]; d2[i] = 0.5 * disp[i] + 0.5 * a2 / nb[i].size; } disp = d2; }
  for (let i = 0; i < P.length; i++) P[i][2] += disp[i];
  return { hm, M };
}
