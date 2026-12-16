import { smin, ellipsoid, addPlate, addCapsule, capsule } from './shapes.js';

/**
 * Procedurální stehenní kost (femur) ze vzdálenostního pole v mm.
 *
 * Části: hlavice (koule v kyčelní jamce), krček skloněný o kolodiafyzární úhel
 * a natočený dopředu (anteverze), velký a malý chocholík (trochanter), dřík
 * s mírným předním obloukem a hřebenem vzadu (linea aspera), rozšíření nad
 * kolenem a dva kondyly s jamkou mezi nimi a žlábkem pro čéšku vpředu.
 *
 * Místní souřadnice levé kosti: počátek ve středu hlavice, Y nahoru,
 * Z dopředu, +X do strany (ven). Střed kolenní štěrbiny leží přesně pod
 * hlavicí v (0, −L, 0), takže mechanická osa nohy je svislá. Pravá kost se
 * zrcadlí (side = −1).
 *
 * Průměrné hodnoty dospělého muže: průměr hlavice 48 mm (žena 43),
 * kolodiafyzární úhel 128° (dítě 6 let asi 136°), anteverze krčku 12°
 * (dítě až 25°), femorální offset 42 mm, šířka kondylů 84 mm (žena 75).
 * Zdroje: přehledy morfometrie proximálního femuru (např. PMC4568434)
 * a distálního femuru (bicondylar width u artroplastik).
 */

export const FEMUR_PROFILES = {
  male: { L: 422, hr: 24, nsa: 128, av: 12, off: 42, bic: 42, sh: 14 },
  female: { L: 422, hr: 23, nsa: 127, av: 14, off: 40, bic: 40, sh: 13.5 },
  child6: { L: 422, hr: 25, nsa: 136, av: 25, off: 36, bic: 43, sh: 14 },
};

const geo = new WeakMap();
/** Předpočítané body kosti z parametrů (jednou pro každý objekt parametrů). */
function femurGeometry(p) {
  let g = geo.get(p);
  if (g) return g;
  const rad = Math.PI / 180;
  const tilt = 6 * rad; // anatomická osa dříku je od mechanické odkloněná o 6°
  const d = [-Math.sin(tilt), -Math.cos(tilt)]; // směr dříku dolů (k vnitřní straně)
  const thd = Math.atan2(d[1], d[0]);
  const u = [Math.cos(thd - p.nsa * rad), Math.sin(thd - p.nsa * rad)]; // od krčku k hlavici
  // Dolní bod osy dříku B: vzdálenost středu hlavice od osy dříku = offset.
  // Vzdálenost počátku od přímky B + t·d je |Bx·dy − By·dx|.
  const By = -p.L + 60;
  const B = [(p.off - Math.abs(By * d[0])) / Math.abs(d[1]), By, 0];
  // Průsečík osy krčku (−nl·u) s osou dříku (B − t·d):  t·d − nl·u = B.
  const det = d[0] * -u[1] + u[0] * d[1];
  const nl = (d[0] * B[1] - d[1] * B[0]) / det;
  // Anteverze: hlavice míří dopředu, krček jde od hlavice ven a mírně dozadu.
  const av = p.av * Math.PI / 180;
  const S = [-u[0] * nl * Math.cos(av), -u[1] * nl, u[0] * nl * Math.sin(av)];
  const neckDir = [-S[0], -S[1], -S[2]];
  const nlen = Math.hypot(...neckDir);
  g = { B, S, d: [d[0], d[1], 0], nl, n: neckDir.map((v) => v / nlen) };
  geo.set(p, g);
  return g;
}

const UP = [0, 1, 0], FWD = [0, 0, 1];

/** Vzdálenost (mm) k levé stehenní kosti (pravá: x se zrcadlí). */
export function femurDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  const g = femurGeometry(p);
  const { S, B } = g;
  const k = 5;
  const hr = p.hr, L = p.L, bic = p.bic, sh = p.sh;
  // Hlavice.
  let d = Math.sqrt(x * x + y * y + z * z) - hr;
  // Krček: z boku vyšší než zepředu, k bázi se rozšiřuje.
  const nA = [g.n[0] * hr * 0.2, g.n[1] * hr * 0.2, g.n[2] * hr * 0.2];
  const nB = [S[0] - g.n[0] * 6, S[1] - g.n[1] * 6, S[2] - g.n[2] * 6];
  d = addPlate(d, k, x, y, z, nA, nB, UP, hr * 0.62, hr * 0.85, hr * 0.5, hr * 0.62);
  // Velký chocholík: nahoře zvenku, vršek asi ve výšce středu hlavice,
  // splývá s horním koncem dříku.
  const GT = [S[0] + 13, S[1] + 4, S[2] - 6];
  d = smin(d, ellipsoid(x, y, z, GT, [12, 27, 17]), 8);
  // Malý chocholík: vzadu uvnitř pod krčkem.
  d = addCapsule(d, 4, x, y, z, [S[0] - 4, S[1] - 32, S[2] - 6], [S[0] - 15, S[1] - 43, S[2] - 16], 7, 6.5);
  // Intertrochanterický hřeben vzadu mezi chocholíky.
  d = addCapsule(d, 5, x, y, z, [GT[0] - 2, GT[1] - 10, GT[2] - 10], [S[0] - 12, S[1] - 40, S[2] - 14], 5, 4.5);
  // Dřík s předním obloukem: řetěz zaoblených kuželů, na sebe plynule
  // navazujících (stejný poloměr ve spoji, takže bez švu).
  const top = [S[0] - g.d[0] * 10, S[1] - g.d[1] * 10, S[2]];
  const mid = [(top[0] + B[0]) / 2, (top[1] + B[1]) / 2, (top[2] + B[2]) / 2 + 7];
  const q1 = [(top[0] + mid[0]) / 2, (top[1] + mid[1]) / 2, (top[2] + mid[2]) / 2 + 2];
  const q3 = [(mid[0] + B[0]) / 2, (mid[1] + B[1]) / 2, (mid[2] + B[2]) / 2 + 2];
  // Navazující kusy se spojují bez zaoblení (k = 0): hladké sjednocení by
  // ve spoji, kde se povrchy kryjí, udělalo prstenec.
  let sd = capsule(x, y, z, q1, mid, sh + 0.8, sh);
  sd = Math.min(sd, capsule(x, y, z, mid, q3, sh, sh + 0.5));
  sd = Math.min(sd, capsule(x, y, z, q3, B, sh + 0.5, sh + 1.5));
  sd = Math.min(sd, capsule(x, y, z, top, q1, sh + 3, sh + 0.8));
  d = smin(d, sd, k);
  // Linea aspera: hřeben na zadní straně dříku.
  d = addCapsule(d, 6, x, y, z, [top[0] - 4, top[1] - 50, top[2] - sh + 2], [mid[0], mid[1], mid[2] - sh - 1], 3.5, 4);
  d = addCapsule(d, 6, x, y, z, [mid[0], mid[1], mid[2] - sh - 1], [B[0] + 2, B[1] + 30, B[2] - sh], 4, 3);
  // Rozšíření nad kolenem k oběma kondylům.
  const D = [0, -L + 30, -3];
  const B2 = [B[0], B[1] + 25, B[2]]; // začátek rozšíření schovaný uvnitř dříku
  d = addPlate(d, k + 3, x, y, z, B2, D, FWD, sh - 2, 25, sh - 2, bic * 0.8);
  // Kondyly (vnitřní a zevní), vzadu přesahují dřík.
  const cy = -L + 23;
  for (const s of [-1, 1]) d = smin(d, ellipsoid(x, y, z, [s * bic * 0.52, cy, -7], [bic * 0.33, 23, 30]), k);
  // Plocha pro čéšku vpředu nad kondyly.
  d = smin(d, ellipsoid(x, y, z, [0, -L + 42, 12], [bic * 0.78, 22, 13]), k);
  // Jamka mezi kondyly (vzadu dole) a žlábek pro čéšku (vpředu).
  d = Math.max(d, -capsule(x, y, z, [0, -L + 4, -45], [0, -L + 12, -4], 9));
  d = Math.max(d, -capsule(x, y, z, [0, -L + 62, 32], [0, -L + 22, 28], 6.5));
  return d;
}

/** Obálka (mm, místní souřadnice). */
export function femurBounds(p) {
  const s = p.side || 1;
  const lo = -Math.max(p.bic * 1.0, p.hr) - 10, hi = 75;
  return { min: [s > 0 ? lo : -hi, -p.L - 8, -48], max: [s > 0 ? hi : -lo, p.hr + 8, 42] };
}
