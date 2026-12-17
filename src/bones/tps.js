// Thin-plate spline ve 3D: hladká deformace prostoru daná dvojicemi bodů
// (zdrojový bod → cílový bod). Bez importů, aby šla použít ve Workeru.
//
// f(x) = a0 + A·x + Σ wᵢ·|x − cᵢ|   (jádro |r| je ve 3D biharmonické,
// takže deformace má nejmenší „ohybovou energii“ ze všech, které body trefí).

/**
 * Spočítá spline, která posune body src přesně na dst.
 * @param src pole [x, y, z]
 * @param dst pole [x, y, z] stejné délky
 * @returns { c, w, a } – c: zdrojové body (ploché pole), w: váhy (n×3), a: afinní část (4×3)
 */
export function fitTps(src, dst) {
  const n = src.length, N = n + 4;
  // Soustava [K P; Pᵀ 0] · [W; a] = [Y; 0], řešená pro všechny tři osy najednou.
  const M = Array.from({ length: N }, () => new Float64Array(N + 3));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      M[i][j] = Math.hypot(src[i][0] - src[j][0], src[i][1] - src[j][1], src[i][2] - src[j][2]);
    }
    const P = [1, src[i][0], src[i][1], src[i][2]];
    for (let k = 0; k < 4; k++) { M[i][n + k] = P[k]; M[n + k][i] = P[k]; }
    for (let d = 0; d < 3; d++) M[i][N + d] = dst[i][d];
  }
  // Gaussova eliminace s výběrem hlavního prvku (soustava je malá, desítky bodů).
  for (let col = 0; col < N; col++) {
    let piv = col;
    for (let r = col + 1; r < N; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const p = M[col][col];
    if (Math.abs(p) < 1e-12) throw new Error('TPS: body jsou v jedné rovině nebo se opakují');
    for (let r = 0; r < N; r++) {
      if (r === col) continue;
      const f = M[r][col] / p;
      if (f === 0) continue;
      for (let k = col; k < N + 3; k++) M[r][k] -= f * M[col][k];
    }
  }
  const sol = M.map((row, i) => [row[N] / row[i], row[N + 1] / row[i], row[N + 2] / row[i]]);
  const c = new Float64Array(3 * n), w = new Float64Array(3 * n), a = new Float64Array(12);
  for (let i = 0; i < n; i++) {
    for (let d = 0; d < 3; d++) { c[3 * i + d] = src[i][d]; w[3 * i + d] = sol[i][d]; }
  }
  for (let k = 0; k < 4; k++) for (let d = 0; d < 3; d++) a[3 * k + d] = sol[n + k][d];
  return { c, w, a };
}

/** Hodnota spline v bodě (x, y, z); výsledek zapíše do out (pole délky 3). */
export function evalTps(t, x, y, z, out) {
  const { c, w, a } = t;
  let ox = a[0] + a[3] * x + a[6] * y + a[9] * z;
  let oy = a[1] + a[4] * x + a[7] * y + a[10] * z;
  let oz = a[2] + a[5] * x + a[8] * y + a[11] * z;
  for (let i = 0; i < c.length; i += 3) {
    const r = Math.hypot(x - c[i], y - c[i + 1], z - c[i + 2]);
    ox += w[i] * r; oy += w[i + 1] * r; oz += w[i + 2] * r;
  }
  out[0] = ox; out[1] = oy; out[2] = oz;
  return out;
}
