// Zjemnění sítě jen v části těla (ňadra): jeden krok dělení Catmull-Clark.
// Uvnitř oblasti se plochy rozdělí na čtyři a povrch se zaoblí, na okraji
// oblasti zůstanou původní vrcholy na místě a hrany se rozpůlí, takže sousední
// (nezjemněné) plochy dostanou vrchol navíc a nevznikne díra.
// Každý nový vrchol je vážený průměr starých (lineární), proto se stejně
// přepočítají i tvary (morph) a váhy kůže.

/**
 * nV: počet vrcholů, faces: plochy (indexy), inRegion(f): má se plocha zjemnit?
 * Vrací { faces: nové plochy, rows: [[ [idx, w], … ], …] pro nové vrcholy (indexy od nV) }.
 */
export function refinePlan(nV, faces, inRegion) {
  const R = faces.map((f) => f.length === 4 && inRegion(f));
  const ek = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const edgeFaces = new Map();
  faces.forEach((f, i) => f.forEach((a, k) => { const e = ek(a, f[(k + 1) % f.length]); if (!edgeFaces.has(e)) edgeFaces.set(e, []); edgeFaces.get(e).push(i); }));
  const rows = [];
  const add = (row) => { rows.push(row); return nV + rows.length - 1; };
  // body ploch
  const fp = new Map();
  faces.forEach((f, i) => { if (R[i]) fp.set(i, add(f.map((v) => [v, 1 / f.length]))); });
  // body hran
  const ep = new Map();
  const boundaryV = new Set();
  faces.forEach((f, i) => { if (!R[i]) for (const v of f) boundaryV.add(v); });
  faces.forEach((f, i) => {
    if (!R[i]) return;
    f.forEach((a, k) => {
      const b = f[(k + 1) % 4], e = ek(a, b);
      if (ep.has(e)) return;
      const fs = edgeFaces.get(e);
      if (fs.length === 2 && R[fs[0]] && R[fs[1]]) {
        const row = [[a, 0.25], [b, 0.25]];
        for (const g of fs) for (const [v, w] of rowsOf(fp.get(g))) row.push([v, w * 0.25]);
        ep.set(e, add(row));
      } else ep.set(e, add([[a, 0.5], [b, 0.5]]));
    });
  });
  function rowsOf(idx) { return rows[idx - nV]; }
  // posun původních vrcholů uvnitř oblasti (pravidlo Catmull-Clark)
  const moved = new Map();
  const vFaces = new Map();
  faces.forEach((f, i) => { if (R[i]) for (const v of f) { if (!vFaces.has(v)) vFaces.set(v, []); vFaces.get(v).push(i); } });
  for (const [v, fs] of vFaces) {
    if (boundaryV.has(v)) continue;
    const n = fs.length;
    const nbs = new Set();
    for (const i of fs) { const f = faces[i], k = f.indexOf(v); nbs.add(f[(k + 1) % 4]); nbs.add(f[(k + 3) % 4]); }
    if (nbs.size !== n) continue; // neobvyklé okolí: vrchol nechat
    const acc = new Map(); const put = (u, w) => acc.set(u, (acc.get(u) ?? 0) + w);
    for (const i of fs) for (const [u, w] of rowsOf(fp.get(i))) put(u, w / n / n);          // Q / n
    for (const u of nbs) { put(v, 1 / n / n); put(u, 1 / n / n); }                          // 2R / n, R = průměr středů hran
    put(v, (n - 3) / n);
    moved.set(v, [...acc]);
  }
  // nové plochy; src[i] = [rodičovská plocha, váhy rohů rodiče pro každý roh] (pro UV po rozích)
  const out = [], src = [];
  const one = (n, k) => { const w = new Array(n).fill(0); w[k] = 1; return w; };
  const half = (n, k) => { const w = new Array(n).fill(0); w[k] = 0.5; w[(k + 1) % n] = 0.5; return w; };
  faces.forEach((f, i) => {
    if (R[i]) {
      const c = fp.get(i), e = f.map((a, k) => ep.get(ek(a, f[(k + 1) % 4])));
      for (let k = 0; k < 4; k++) {
        out.push([f[k], e[k], c, e[(k + 3) % 4]]);
        src.push([i, [one(4, k), half(4, k), [0.25, 0.25, 0.25, 0.25], half(4, (k + 3) % 4)]]);
      }
    } else {
      const g = [], w = [], n = f.length;
      f.forEach((a, k) => {
        g.push(a); w.push(one(n, k));
        const m = ep.get(ek(a, f[(k + 1) % n])); if (m !== undefined) { g.push(m); w.push(half(n, k)); }
      });
      out.push(g); src.push([i, w]);
    }
  });
  return { faces: out, rows, moved, src };
}

/** Použije plán na veličinu po vrcholech (dim složek): vrátí nové pole delší o nové vrcholy. */
export function refineAttr(plan, arr, dim) {
  const nV = arr.length / dim, out = new Float64Array((nV + plan.rows.length) * dim);
  out.set(arr);
  plan.rows.forEach((row, r) => { for (const [v, w] of row) for (let c = 0; c < dim; c++) out[(nV + r) * dim + c] += w * arr[v * dim + c]; });
  for (const [v, row] of plan.moved) for (let c = 0; c < dim; c++) { let a = 0; for (const [u, w] of row) a += w * arr[u * dim + c]; out[v * dim + c] = a; }
  return out;
}

/** UV po rozích ploch (pole [[u, v], …] pro každou plochu) přepočtené na nové plochy. */
export function refineCornerUV(plan, uvs) {
  return plan.src.map(([pf, ws]) => ws.map((w) => {
    let u = 0, v = 0; w.forEach((x, j) => { if (x) { u += x * uvs[pf][j][0]; v += x * uvs[pf][j][1]; } });
    return [u, v];
  }));
}
/** Hodnota po plochách (např. materiál) pro nové plochy. */
export const refineFaceAttr = (plan, arr) => plan.src.map(([pf]) => arr[pf]);
