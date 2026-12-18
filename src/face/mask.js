// Přenos nosu a rtů z referenční masky obličeje (výšková mapa zepředu) na
// obličej z lebky. Bez importů, aby šlo běžet ve Workeru.
//
// 1. Body masky (špička nosu, podnosí, křídla nosu, kořen nosu, koutky
//    a střed úst) se 2D thin-plate spline natáhnou na polohy, které určila
//    lebka (forenzní pravidla), takže šířka nosu, výška špičky a šířka úst
//    zůstávají podle kosti.
// 2. Výška masky se přenese v měřítku obličeje; posun mezi maskou a forenzním
//    povrchem se dopočítá harmonickou interpolací z okraje oblasti, takže
//    maska na okraji plynule navazuje a uvnitř si drží svůj tvar.

/** Rozbalí masku: výšky v 0,01 mm → mm (NaN mimo masku). */
export function unpackMask(meta, u16) {
  const H = new Float32Array(meta.n * meta.n);
  for (let i = 0; i < H.length; i++) H[i] = u16[i] ? u16[i] / 100 : NaN;
  return { ...meta, H };
}

/** 2D thin-plate spline (jádro r² log r) z bodů src do dst. */
function fitTps2(src, dst) {
  const n = src.length, N = n + 3;
  const M = Array.from({ length: N }, () => new Float64Array(N + 2));
  const U = (r2) => (r2 < 1e-12 ? 0 : r2 * Math.log(r2) * 0.5);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) M[i][j] = U((src[i][0] - src[j][0]) ** 2 + (src[i][1] - src[j][1]) ** 2);
    M[i][i] += 1e-3; // nepatrné vyhlazení kvůli stabilitě
    const P = [1, src[i][0], src[i][1]];
    for (let k = 0; k < 3; k++) { M[i][n + k] = P[k]; M[n + k][i] = P[k]; }
    M[i][N] = dst[i][0]; M[i][N + 1] = dst[i][1];
  }
  for (let c = 0; c < N; c++) {
    let p = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < N; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k < N + 2; k++) M[r][k] -= f * M[c][k];
    }
  }
  const sol = M.map((row, i) => [row[N] / row[i], row[N + 1] / row[i]]);
  return (x, y) => {
    let ox = sol[n][0] + sol[n + 1][0] * x + sol[n + 2][0] * y, oy = sol[n][1] + sol[n + 1][1] * x + sol[n + 2][1] * y;
    for (let i = 0; i < n; i++) {
      const u = U((x - src[i][0]) ** 2 + (y - src[i][1]) ** 2);
      ox += sol[i][0] * u; oy += sol[i][1] * u;
    }
    return [ox, oy];
  };
}

/** Bilineární výška masky v bodě (mm); NaN mimo masku. */
function sampleMask(m, x, y) {
  const fx = (x - m.x0) / m.step, fy = (y - m.y0) / m.step;
  const i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= m.n - 1 || j >= m.n - 1) return NaN;
  const u = fx - i, v = fy - j, H = m.H, n = m.n;
  const a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], d = H[(j + 1) * n + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/**
 * Pole výšek pro oblast nosu a úst v souřadnicích lebky.
 * @param m       maska (unpackMask)
 * @param T       cílové body na obličeji: { n, prn, sn, st, chL, chR, alL, alR } ([x, y] v mm)
 * @param frontZ  (x, y) → z forenzního povrchu (bez nosu a rtů) zepředu
 * @param region  { nose: {c, r}, mouth: {c, r} } elipsy oblasti (x, y)
 * @returns { Z(x,y), W(x,y), groove: [[x,y]] štěrbina úst v cílových souřadnicích }
 */
export function maskField(m, T, frontZ, region, { detailAmp = 1, warp = 'similar' } = {}) {
  // Mapování masky na obličej. 'similar': jen měřítko a posun, maska si drží
  // své proporce (vypadá nejpřirozeněji). 'tps': body masky se natáhnou přesně
  // na polohy z lebky (věrnější kosti, ale tvar se deformuje).
  // Střed: mezi koutky a mezi křídly nosu (špička bývá kvůli natočení masky stranou).
  const xm = (m.lm.chL[0] + m.lm.chR[0] + m.lm.alL[0] + m.lm.alR[0]) / 4;
  // Natočení masky: špička nosu (vystupuje nejvíc) je stranou od středu.
  // Narovnáme to zkosením x úměrně výšce: x' = x − s·(h − h0).
  {
    const h0 = (sampleMask(m, ...m.lm.alL) + sampleMask(m, ...m.lm.alR)) / 2, hP = sampleMask(m, ...m.lm.prn);
    const sh = (m.lm.prn[0] - xm) / (hP - h0);
    if (Number.isFinite(sh) && Math.abs(sh) < 0.5) {
      const H2 = new Float32Array(m.H.length), n = m.n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const u = m.x0 + i * m.step, v = m.y0 + j * m.step;
        let h = sampleMask(m, u, v);
        for (let it = 0; it < 4 && Number.isFinite(h); it++) h = sampleMask(m, u + sh * (h - h0), v);
        H2[j * n + i] = h;
      }
      m = { ...m, H: H2 };
    }
  }
  let toMask, toFace;
  if (warp === 'tps') {
    const keys = ['n', 'prn', 'sn', 'st', 'chL', 'chR', 'alL', 'alR'];
    const S = keys.map((k) => m.lm[k]), D = keys.map((k) => T[k]);
    const cS = mean(S), cD = mean(D);
    const sc0 = Math.sqrt(D.reduce((s, p) => s + (p[0] - cD[0]) ** 2 + (p[1] - cD[1]) ** 2, 0) / S.reduce((s, p) => s + (p[0] - cS[0]) ** 2 + (p[1] - cS[1]) ** 2, 0));
    const anchorsD = [], anchorsS = [];
    for (let a = 0; a < 12; a++) {
      const t = (a / 12) * 2 * Math.PI, p = [cD[0] + 85 * Math.cos(t), cD[1] + 95 * Math.sin(t)];
      anchorsD.push(p); anchorsS.push([cS[0] + (p[0] - cD[0]) / sc0, cS[1] + (p[1] - cD[1]) / sc0]);
    }
    toMask = fitTps2([...D, ...anchorsD], [...S, ...anchorsS]);
    toFace = fitTps2([...S, ...anchorsS], [...D, ...anchorsD]);
  } else {
    // Svisle podle kořene nosu, špičky, podnosí a úst (nejmenší čtverce).
    const keys = ['n', 'prn', 'sn', 'st'];
    const sy = keys.map((k) => m.lm[k][1]), dy = keys.map((k) => T[k][1]);
    const ms = sy.reduce((a, b) => a + b) / 4, md = dy.reduce((a, b) => a + b) / 4;
    const k = sy.reduce((a, v, i) => a + (v - ms) * (dy[i] - md), 0) / sy.reduce((a, v) => a + (v - ms) ** 2, 0);
    toMask = (x, y) => [xm + x / k, ms + (y - md) / k];
    toFace = (u, v) => [(u - xm) * k, md + (v - ms) * k];
  }
  const P = (k) => toFace(...m.lm[k]);
  const sc = (P('n')[1] - P('st')[1]) / (m.lm.n[1] - m.lm.st[1]); // měřítko výšek
  // Mřížka 1 mm přes celý obličej. Jádro (nos a ústa) bere tvar z masky
  // celý, zbytek obličeje (obočí, okolí očí, rýhy u nosu, brada) jen jemné
  // detaily z masky nad forenzním povrchem, takže tváře a spánky zůstávají
  // podle lebky.
  const ell = (e, x, y) => Math.hypot((x - e.c[0]) / e.r[0], (y - e.c[1]) / e.r[1]);
  const rr = (x, y) => Math.min(ell(region.nose, x, y), ell(region.mouth, x, y));
  const rf = (x, y) => ell(region.face, x, y);
  const st = 0.5, x0 = -region.face.r[0] - 2;
  const y0 = region.face.c[1] - region.face.r[1] - 2, y1 = region.face.c[1] + region.face.r[1] + 2;
  const nx = Math.ceil(-2 * x0 / st) + 1, ny = Math.ceil((y1 - y0) / st) + 1;
  const Zm = new Float32Array(nx * ny), Zf = new Float32Array(nx * ny), inside = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * st, y = y0 + j * st, k = j * nx + i;
    const [u, v] = toMask(x, y);
    Zm[k] = sampleMask(m, u, v) * sc;
    Zf[k] = rf(x, y) <= 1.05 || rr(x, y) <= 1.25 ? frontZ(x, y) : NaN;
    inside[k] = rr(x, y) < 1 && Number.isFinite(Zm[k]) ? 1 : 0;
  }
  // Lehké vyhlazení masky (strniště a póry by dělaly zubaté rty).
  const blur121 = (A, passes) => {
    for (let pass = 0; pass < passes; pass++) for (const dx of [1, 0]) {
      const src = A.slice();
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        const lo = dx ? src[k - 1] : src[k - nx], hi = dx ? src[k + 1] : src[k + nx];
        if (Number.isFinite(lo) && Number.isFinite(hi) && Number.isFinite(src[k])) A[k] = 0.25 * lo + 0.5 * src[k] + 0.25 * hi;
      }
    }
    return A;
  };
  blur121(Zm, 1);
  const smooth = (t) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };
  // Strmé stěny (spodek nosu, dírky, štěrbina úst) jsou v rastru zubaté
  // a síť se na nich mačká: tam vyhladit víc.
  {
    const soft = blur121(Zm.slice(), 8);
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      const g = Math.hypot(soft[k + 1] - soft[k - 1], soft[k + nx] - soft[k - nx]) / (2 * st);
      if (Number.isFinite(g) && Number.isFinite(soft[k])) Zm[k] += (soft[k] - Zm[k]) * smooth((g - 1) / 2);
    }
  }
  // Jemné detaily: maska minus její silně rozmazaná verze (σ ≈ 6 mm).
  const low = blur121(Zm.slice(), 288);
  const hp = new Float32Array(nx * ny);
  for (let k = 0; k < hp.length; k++) hp[k] = Number.isFinite(Zm[k]) && Number.isFinite(low[k]) ? Zm[k] - low[k] : 0;

  // Posun jádra: rozdíl na okraji oblasti, dovnitř harmonicky (Laplace).
  const off = new Float32Array(nx * ny);
  let sum = 0, cnt = 0;
  for (let k = 0; k < off.length; k++) if (!inside[k] && Number.isFinite(Zf[k]) && Number.isFinite(Zm[k])) { off[k] = Zf[k] - Zm[k]; sum += off[k]; cnt++; }
  const avg = cnt ? sum / cnt : 0;
  for (let k = 0; k < off.length; k++) if (inside[k] || !Number.isFinite(off[k]) || !(Number.isFinite(Zf[k]) && Number.isFinite(Zm[k]))) off[k] = avg;
  for (let it = 0; it < 1500; it++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i;
    if (inside[k]) off[k] = 0.25 * (off[k - 1] + off[k + 1] + off[k - nx] + off[k + nx]);
  }
  const Zfinal = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * st, y = y0 + j * st;
    const core = Zm[k] + off[k], det = Zf[k] + detailAmp * hp[k];
    const wc = Number.isFinite(core) ? smooth((1 - rr(x, y)) / 0.3) : 0;
    Zfinal[k] = Number.isFinite(det) ? (wc > 0 ? det + (core - det) * wc : det) : core;
  }
  const grid = (A, x, y) => {
    const fx = (x - x0) / st, fy = (y - y0) / st, i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return NaN;
    const u = fx - i, v = fy - j;
    return (A[j * nx + i] * (1 - u) + A[j * nx + i + 1] * u) * (1 - v) + (A[(j + 1) * nx + i] * (1 - u) + A[(j + 1) * nx + i + 1] * u) * v;
  };
  // Okraj masky: kde maska končí (malé masky dětí), přenos plynule vypnout.
  const valid = new Float32Array(nx * ny);
  for (let k = 0; k < valid.length; k++) valid[k] = Number.isFinite(Zm[k]) && Number.isFinite(Zfinal[k]) ? 1 : 0;
  blur121(valid, 40);
  for (let k = 0; k < valid.length; k++) valid[k] = smooth((valid[k] - 0.5) / 0.45);
  // Oči: víčka a oční koule zůstávají z modelu, maska je tu vypnutá.
  const eyeOut = (x, y) => Math.min(...(region.eyes ?? []).map((e) => smooth((ell(e, x, y) - 1) / 0.35)), 1);
  return {
    Z: (x, y) => 0.5 * (grid(Zfinal, x, y) + grid(Zfinal, -x, y)), // souměrně: maska je mírně křivá
    W: (x, y) => Math.max(smooth((1 - rr(x, y)) / 0.3), smooth((1 - rf(x, y)) / 0.25) * eyeOut(x, y)) * Math.min(grid(valid, x, y), grid(valid, -x, y)) || 0,
    groove: m.lm.groove.map(([u, v]) => toFace(u, v)),
    lm: { sn: P('sn'), prn: P('prn'), alL: P('alL'), alR: P('alR') },
  };
}

const mean = (P) => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
