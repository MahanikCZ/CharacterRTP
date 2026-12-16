// Vzdálenostní pole uložené v mřížce (lebka, čelist). Bez importů, aby šlo použít ve Workeru.

/** Vzdálenost k povrchu z mřížky (trilineární interpolace), pro sdf.js. Souřadnice v mm. */
export function gridDistance(g, x, y, z) {
  const [ox, oy, oz] = g.origin, st = g.step, [nx, ny, nz] = g.dims;
  const fx = (x - ox) / st, fy = (y - oy) / st, fz = (z - oz) / st;
  if (fx < 0 || fy < 0 || fz < 0 || fx > nx - 1 || fy > ny - 1 || fz > nz - 1) {
    // Mimo mřížku: vzdálenost k jejímu kvádru + okraj 6 mm (spodní odhad).
    const dx = Math.max(-fx, 0, fx - (nx - 1)), dy = Math.max(-fy, 0, fy - (ny - 1)), dz = Math.max(-fz, 0, fz - (nz - 1));
    return Math.sqrt(dx * dx + dy * dy + dz * dz) * st + 6;
  }
  const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(ny - 2, Math.floor(fy)), k = Math.min(nz - 2, Math.floor(fz));
  const u = fx - i, v = fy - j, w = fz - k, d = g.data;
  const at = (a, b, c2) => d[(a * ny + b) * nz + c2];
  const l = (a, b, t) => a + (b - a) * t;
  const c00 = l(at(i, j, k), at(i + 1, j, k), u), c10 = l(at(i, j + 1, k), at(i + 1, j + 1, k), u);
  const c01 = l(at(i, j, k + 1), at(i + 1, j, k + 1), u), c11 = l(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u);
  return l(l(c00, c10, v), l(c01, c11, v), w) * g.unit;
}
