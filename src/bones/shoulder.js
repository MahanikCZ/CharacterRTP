import { smin, ellipsoid, capsule, addCapsule, plate, triangle } from './shapes.js';

/**
 * Hrudní kost, lopatka a pažní kost: vzdálenostní pole v mm.
 * Souřadnice: Y nahoru, Z dopředu, +X do strany (ven); pravá strana se
 * zrcadlí přes side = −1. Rozměry jsou pro dospělého muže 175,5 cm,
 * násobí se měřítkem postavy.
 *
 * Hrudní kost (sternum): rukojeť (manubrium, asi 50 mm, nahoře široká
 * s jamkou), tělo (asi 100 mm) a mečovitý výběžek (asi 40 mm). Ženská
 * hrudní kost je kratší, hlavně tělo.
 *
 * Lopatka: tenká trojúhelníková kost na zadní straně hrudníku (asi od 2. do
 * 7. žebra), s hřebenem (spina), který pokračuje do nadpažku (acromion) nad
 * ramenním kloubem, se zobákovitým výběžkem (coracoid) vpředu a s mělkou
 * kloubní jamkou (glenoid) pro hlavici pažní kosti.
 *
 * Pažní kost: hlavice (poloměr asi 23 mm u muže, 20,5 mm u ženy), velký
 * a malý hrbol, dřík s drsnatinou pro deltový sval a dole kladka (trochlea),
 * hlavička (capitulum) a nadkůstky lokte.
 */

export function sternumDistance(p, x, y, z) {
  const k = 2.5;
  // Rukojeť s jamkou nahoře (incisura jugularis).
  let d = plate(x, y, z, [0, -3, 0], [0, -p.mh, 0], [1, 0, 0], p.mw, p.mw * 0.62, p.t * 1.1, p.t);
  d = Math.max(d, -(Math.sqrt(x * x + (y - 3) ** 2) - 9));
  // Tělo (nejširší dole) a mečovitý výběžek.
  d = smin(d, plate(x, y, z, [0, -p.mh - 1, 0], [0, -p.mh - p.bh, 0], [1, 0, 0], p.bw1, p.bw2, p.t, p.t * 0.9), k);
  d = smin(d, plate(x, y, z, [0, -p.mh - p.bh + 2, 0], [0, -p.mh - p.bh - p.xh, 3], [1, 0, 0], 7, 2.5, 3, 1.8), k);
  return d;
}
export function sternumBounds(p) {
  const w = p.mw + 4;
  return { min: [-w, -p.mh - p.bh - p.xh - 6, -p.t - 6], max: [w, 6, p.t + 8] };
}

// ---------- Lopatka ----------
// Šablona levé lopatky (mm): počátek ve středu kloubní jamky, +X ven.
// Souřadnice Z jsou pro lopatku, jejíž vnitřní okraj je 60 mm za jamkou;
// skutečná hloubka (podle zakřivení hrudníku) se nastaví parametrem dz.
const SCAP = {
  SA: [-88, 30, -60], IA: [-72, -128, -56], MB: [-90, 0, -62], C: [-58, -45, -40],
  LN1: [-16, 15, -9], LN2: [-16, -20, -10], CB: [-30, 22, -14],
  SP: [[-88, 2, -64], [-45, 15, -55], [-12, 28, -42]],
  AC: [[-12, 30, -42], [14, 38, -22], [26, 37, 2]],
  CO: [[-28, 22, -8], [-18, 34, 14], [-4, 26, 32]],
};
const scapCache = new WeakMap();
function scapPoints(p) {
  let g = scapCache.get(p);
  if (g) return g;
  const f = (q) => [q[0] * p.k, q[1] * p.k, q[2] * p.k * (p.dz / 60)];
  g = {};
  for (const [key, v] of Object.entries(SCAP)) g[key] = Array.isArray(v[0]) ? v.map(f) : f(v);
  scapCache.set(p, g);
  return g;
}

export function scapulaDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  const g = scapPoints(p), k = 5, K = p.k;
  // Tělo lopatky: tenká plocha z trojúhelníků kolem středu C.
  const rim = [g.SA, g.MB, g.IA, g.LN2, g.LN1, g.CB];
  let d = 1e9;
  for (let i = 0; i < rim.length; i++) d = smin(d, triangle(x, y, z, g.C, rim[i], rim[(i + 1) % rim.length]) - 2.2 * K, 8 * K);
  // Okraje: zesílený zevní okraj, tenčí vnitřní a horní.
  let rimD = capsule(x, y, z, g.LN2, g.IA, 6 * K, 4 * K);
  rimD = Math.min(rimD, capsule(x, y, z, g.SA, g.MB, 3 * K, 3.2 * K), capsule(x, y, z, g.MB, g.IA, 3.2 * K, 4 * K));
  rimD = Math.min(rimD, capsule(x, y, z, g.SA, g.CB, 2.6 * K, 3 * K));
  d = smin(d, rimD, k);
  // Krček a kloubní jamka (mělká, hruškovitá, otevřená ven).
  d = smin(d, capsule(x, y, z, g.LN1, g.LN2, 8 * K), k);
  d = smin(d, ellipsoid(x, y, z, [-6 * K, -2 * K, -1 * K], [9 * K, 19 * K, 13 * K]), k);
  d = Math.max(d, -(Math.sqrt((x - 32 * K) ** 2 + (y + 2 * K) ** 2 + z * z) - 31 * K));
  // Hřeben lopatky (vystupuje dozadu) a nadpažek nad kloubem.
  const [s0, s1, s2] = g.SP;
  let sp = plate(x, y, z, s0, s1, [0, 0, -1], 3 * K, 7 * K, 2.6 * K, 3 * K);
  sp = Math.min(sp, plate(x, y, z, s1, s2, [0, 0, -1], 7 * K, 9 * K, 3 * K, 3.5 * K));
  d = smin(d, sp, k);
  const [a0, a1, a2] = g.AC;
  let ac = plate(x, y, z, a0, a1, [0, 0, 1], 8 * K, 11 * K, 3.5 * K, 3.8 * K);
  ac = Math.min(ac, plate(x, y, z, a1, a2, [1, 0, 0], 11 * K, 10 * K, 3.8 * K, 3.5 * K));
  d = smin(d, ac, k);
  // Zobákovitý výběžek: vpředu, zahnutý ven.
  const [c0, c1, c2] = g.CO;
  d = smin(d, Math.min(capsule(x, y, z, c0, c1, 7 * K, 6 * K), capsule(x, y, z, c1, c2, 6 * K, 5 * K)), k);
  return d;
}
export function scapulaBounds(p) {
  const s = p.side || 1, K = p.k, zf = p.dz / 60;
  const lo = -100 * K, hi = 42 * K;
  return { min: [s > 0 ? lo : -hi, -140 * K, Math.min(-80 * K * zf, -30 * K)], max: [s > 0 ? hi : -lo, 50 * K, 45 * K] };
}

// ---------- Pažní kost ----------
export function humerusDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  const L = p.L, hr = p.hr, k = 5;
  // Hlavice, anatomický krček, velký a malý hrbol.
  let d = Math.sqrt(x * x + y * y + z * z) - hr;
  d = smin(d, ellipsoid(x, y, z, [hr * 0.45, -hr * 0.55, -1], [hr * 0.8, hr * 0.9, hr * 0.85]), 6);
  d = smin(d, ellipsoid(x, y, z, [hr * 0.95, -hr * 0.25, -2], [8, 14, 12]), 4);
  d = smin(d, ellipsoid(x, y, z, [hr * 0.35, -hr * 0.45, hr * 0.75], [6, 9, 6]), 4);
  // Dřík (řetěz kuželů bez zaoblení ve spojích, pak hladce k hlavici).
  const T = [hr * 0.55, -hr * 1.3, -2], M1 = [hr * 0.45, -0.35 * L, 0], M2 = [3, -0.7 * L, 0], E = [2, -L + 45, 0];
  let sh = capsule(x, y, z, T, M1, 12, 11.5);
  sh = Math.min(sh, capsule(x, y, z, M1, M2, 11.5, 10.5), capsule(x, y, z, M2, E, 10.5, 11));
  d = smin(d, sh, k);
  // Drsnatina pro deltový sval (zevně v polovině dříku).
  d = addCapsule(d, 6, x, y, z, [hr * 0.45 + 10, -0.36 * L, 2], [hr * 0.4 + 9, -0.5 * L, 3], 3.5, 2.5);
  // Rozšíření nad loktem, kladka, hlavička, vnitřní nadkůstek.
  // Dolní konec: tenká trojúhelníková ploška mezi dvěma hranami, které končí nadkůstky.
  d = smin(d, plate(x, y, z, [2, -L + 80, -2], [-3, -L + 16, -4], [1, 0, 0], 8, 22, 8, 6.5), k);
  d = smin(d, capsule(x, y, z, [9, -L + 92, -1], [23, -L + 14, -1], 4.5, 6), 5);
  d = smin(d, capsule(x, y, z, [-5, -L + 88, -2], [-29, -L + 14, -3], 4.5, 6.5), 5);
  d = smin(d, Math.sqrt((x - 13) ** 2 + (y + L - 2) ** 2 + (z - 5) ** 2) - 10, 3);
  d = smin(d, capsule(x, y, z, [-24, -L + 2, 0], [1, -L + 2, 0], 11), 3);
  d = smin(d, ellipsoid(x, y, z, [-30, -L + 14, -2], [8, 9, 8]), 4);
  // Jamka pro okovec loketní kosti vzadu.
  d = Math.max(d, -capsule(x, y, z, [-4, -L + 32, -15], [-4, -L + 12, -15], 8));
  return d;
}
export function humerusBounds(p) {
  const s = p.side || 1;
  const lo = -42, hi = p.hr + 22;
  return { min: [s > 0 ? lo : -hi, -p.L - 16, -32], max: [s > 0 ? hi : -lo, p.hr + 6, p.hr + 10] };
}
