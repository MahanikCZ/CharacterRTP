// Catmull-Clark pro čtyřúhelníky (okraje: střed hrany, okrajové body zůstávají).
export function catmullClark(P, Q) {
  const nv = P.length, out = P.map((p) => p.slice());
  const ek = (a, b) => (a < b ? a * nv + b : b * nv + a);
  const edges = new Map(); // key -> {a,b,faces:[]}
  const fp = Q.map((f) => [0, 1, 2].map((k) => f.reduce((s, i) => s + P[i][k], 0) / f.length));
  Q.forEach((f, fi) => f.forEach((a, j) => { const b = f[(j + 1) % f.length], k = ek(a, b); if (!edges.has(k)) edges.set(k, { a, b, faces: [] }); edges.get(k).faces.push(fi); }));
  const eIdx = new Map(), bnd = new Set();
  for (const [k, e] of edges) {
    let p;
    if (e.faces.length === 2) { const [f1, f2] = e.faces; p = [0, 1, 2].map((c) => (P[e.a][c] + P[e.b][c] + fp[f1][c] + fp[f2][c]) / 4); }
    else { p = [0, 1, 2].map((c) => (P[e.a][c] + P[e.b][c]) / 2); bnd.add(e.a); bnd.add(e.b); }
    eIdx.set(k, out.length); out.push(p);
  }
  // nové polohy původních bodů
  const vf = P.map(() => []), ve = P.map(() => []);
  Q.forEach((f, fi) => f.forEach((i) => vf[i].push(fi)));
  for (const e of edges.values()) { ve[e.a].push(e); ve[e.b].push(e); }
  for (let i = 0; i < nv; i++) {
    if (bnd.has(i) || !vf[i].length) continue;
    const n = vf[i].length;
    const Fa = [0, 1, 2].map((c) => vf[i].reduce((s, f) => s + fp[f][c], 0) / n);
    const Ra = [0, 1, 2].map((c) => ve[i].reduce((s, e) => s + (P[e.a][c] + P[e.b][c]) / 2, 0) / ve[i].length);
    out[i] = [0, 1, 2].map((c) => (Fa[c] + 2 * Ra[c] + (n - 3) * P[i][c]) / n);
  }
  const fIdx = fp.map((p) => { out.push(p); return out.length - 1; });
  const NQ = [];
  Q.forEach((f, fi) => f.forEach((a, j) => {
    const b = f[(j + 1) % f.length], z = f[(j + f.length - 1) % f.length];
    NQ.push([a, eIdx.get(ek(a, b)), fIdx[fi], eIdx.get(ek(z, a))]);
  }));
  return { P: out, Q: NQ };
}
