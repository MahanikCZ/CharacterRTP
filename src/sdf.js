import { sectionAt, radiusAt, tMax } from './loft.js';
import { vertebraDistance, discDistance, sacrumDistance } from './bones/vertebra.js';
import { femurDistance } from './bones/femur.js';
import { pelvisDistance } from './bones/pelvis.js';
import { fibulaDistance, patellaDistance, meniscusDistance } from './bones/knee.js';
import { sternumDistance, scapulaDistance, humerusDistance } from './bones/shoulder.js';
import { gridDistance } from './bones/grid.js';
import { evalTps } from './bones/tps.js';
import { ulnaDistance, radiusDistance, carpusDistance, tarsusDistance } from './bones/distal.js';

const TPS_OUT = [0, 0, 0]; // výsledek inverzní spline lebky (bez alokace v každém bodě)

const MM_SHAPES = { vert: vertebraDistance, disc: discDistance, sacrum: sacrumDistance, femur: femurDistance, pelvis: pelvisDistance,
  fibula: fibulaDistance, patella: patellaDistance, meniscus: meniscusDistance,
  sternum: sternumDistance, scapula: scapulaDistance, humerus: humerusDistance,
  ulna: ulnaDistance, radius: radiusDistance, carpus: carpusDistance, tarsus: tarsusDistance };

/**
 * Vzdálenostní pole (SDF) těles postavy. Pro bod v prostoru vrací vzdálenost
 * k povrchu tělesa: záporná uvnitř, kladná venku, nula přesně na povrchu.
 * Spojením polí všech těles (hladké sjednocení) vznikne jedno uzavřené tělo.
 * Bez knihoven a bez Three.js, aby šlo běžet i ve Web Workeru.
 */

/** Připraví tělesa pro rychlé vyhodnocování (předpočítané hodnoty, obálky). */
export function prepareShapes(shapes, blend) {
  return shapes.map((s) => {
    const p = { ...s };
    if (s.t === 'cyl') {
      p.ba = [s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]];
      p.baba = p.ba[0] ** 2 + p.ba[1] ** 2 + p.ba[2] ** 2;
      p.size = s.r;
      p.min = [0, 1, 2].map((i) => Math.min(s.a[i], s.b[i]) - s.r);
      p.max = [0, 1, 2].map((i) => Math.max(s.a[i], s.b[i]) + s.r);
    } else if (s.t === 'ell') {
      p.size = Math.min(...s.r);
      p.sphere = s.r[0] === s.r[1] && s.r[1] === s.r[2];
      p.min = [0, 1, 2].map((i) => s.c[i] - s.r[i]);
      p.max = [0, 1, 2].map((i) => s.c[i] + s.r[i]);
    } else if (s.t === 'tube') {
      p.size = Math.min(...s.r);
    } else if (s.t === 'grid') {
      // Lebka / čelist z mřížky vzdáleností; nejtenčí části kolem 3 mm.
      p.size = 3 * s.s;
    } else if (MM_SHAPES[s.t]) {
      // Obratle a spol.: obálka je spočtená předem, nejtenčí část asi 2,5 mm.
      p.size = 2.5 * s.s;
    } else if (s.t === 'loft') {
      // Obálka je spočtená už ze sítě (s.min, s.max).
      p.size = Math.min(...s.st.map((x) => Math.min(x.w, x.d))) * s.sc;
      p.T = tMax(s.st);
    } else if (s.t === 'box') {
      p.size = Math.min(...s.h);
      const ext = [0, 1, 2].map((i) => s.ax.reduce((sum, a, k) => sum + Math.abs(a[i]) * s.h[k], 0));
      p.min = [0, 1, 2].map((i) => s.c[i] - ext[i]);
      p.max = [0, 1, 2].map((i) => s.c[i] + ext[i]);
    }
    // Zaoblení spoje nesmí být větší než polovina tělesa, jinak by se
    // slévaly i sousední prsty a měnily proporce.
    p.k = Math.min(blend, 0.5 * p.size);
    return p;
  });
}

/** Vzdálenost bodu (x, y, z) k jednomu tělesu. */
export function shapeDistance(s, x, y, z) {
  const mmFn = MM_SHAPES[s.t];
  // Tvary v mm: s = metry na mm, R = natočení (sloupce: místní osy X, Y, Z ve světě).
  // Bod se převede do místních souřadnic tvaru (R je ortonormální, inverze = transpozice).
  if (mmFn) {
    const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2], R = s.R;
    return mmFn(s.p, (dx * R[0] + dy * R[1] + dz * R[2]) / s.s, (dx * R[3] + dy * R[4] + dz * R[5]) / s.s,
      (dx * R[6] + dy * R[7] + dz * R[8]) / s.s) * s.s;
  }
  if (s.t === 'tube') return tubeDistance(s, x, y, z) - (s.off ?? 0);
  if (s.t === 'grid') {
    const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2], R = s.R;
    let lx = (dx * R[0] + dy * R[1] + dz * R[2]) / s.s, ly = (dx * R[3] + dy * R[4] + dz * R[5]) / s.s,
      lz = (dx * R[6] + dy * R[7] + dz * R[8]) / s.s;
    if (s.tps) {
      // Varianta lebky: bod se vrátí do původní lebky (inverzní spline), kde je
      // uložené pole; vzdálenost se přepočte průměrným zvětšením k.
      evalTps(s.tps, lx, ly, lz, TPS_OUT);
      return gridDistance(s.g, TPS_OUT[0], TPS_OUT[1], TPS_OUT[2]) * s.scale * s.s - (s.off ?? 0);
    }
    return gridDistance(s.g, lx, ly, lz) * s.s - (s.off ?? 0);
  }
  if (s.t === 'ell') {
    const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2];
    if (s.sphere) return Math.sqrt(dx * dx + dy * dy + dz * dz) - s.r[0];
    const k0 = Math.sqrt((dx / s.r[0]) ** 2 + (dy / s.r[1]) ** 2 + (dz / s.r[2]) ** 2);
    const k1 = Math.sqrt((dx / s.r[0] ** 2) ** 2 + (dy / s.r[1] ** 2) ** 2 + (dz / s.r[2] ** 2) ** 2);
    return k1 < 1e-12 ? -s.size : (k0 * (k0 - 1)) / k1;
  }
  if (s.t === 'cyl') {
    // Válec s plochými podstavami (Inigo Quilez, „capped cylinder“).
    const pax = x - s.a[0], pay = y - s.a[1], paz = z - s.a[2];
    const [bx, by, bz] = s.ba, baba = s.baba;
    const paba = pax * bx + pay * by + paz * bz;
    const qx = pax * baba - bx * paba, qy = pay * baba - by * paba, qz = paz * baba - bz * paba;
    const X = Math.sqrt(qx * qx + qy * qy + qz * qz) - s.r * baba;
    const Y = Math.abs(paba - baba * 0.5) - baba * 0.5;
    const x2 = X * X, y2 = Y * Y * baba;
    const d = Math.max(X, Y) < 0 ? -Math.min(x2, y2) : (X > 0 ? x2 : 0) + (Y > 0 ? y2 : 0);
    return (Math.sign(d) * Math.sqrt(Math.abs(d))) / baba;
  }
  if (s.t === 'loft') {
    // Organická kost: vzdálenost k průřezu v místě bodu a k horní/dolní ploše.
    const vx = x - s.a[0], vy = y - s.a[1], vz = z - s.a[2];
    const along = vx * s.ax[0] + vy * s.ax[1] + vz * s.ax[2];
    const t = Math.min(s.T, Math.max(0, along / s.L));
    const sec = sectionAt(s.st, t);
    const qx = vx * s.lat[0] + vy * s.lat[1] + vz * s.lat[2] + sec.cx * s.sc;
    const qz = vx * s.ant[0] + vy * s.ant[1] + vz * s.ant[2] - sec.cz * s.sc;
    const d2 = Math.hypot(qx, qz) - radiusAt(sec, Math.atan2(qz, qx)) * s.sc;
    const dAx = Math.max(-along, along - s.T * s.L);
    return dAx > 0 && d2 > 0 ? Math.hypot(dAx, d2) : Math.max(d2, dAx);
  }
  // Natočený kvádr: převod do jeho lokálních os.
  const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2];
  let out = 0, inside = -Infinity;
  for (let i = 0; i < 3; i++) {
    const a = s.ax[i];
    const q = Math.abs(dx * a[0] + dy * a[1] + dz * a[2]) - s.h[i];
    if (q > 0) out += q * q;
    if (q > inside) inside = q;
  }
  return Math.sqrt(out) + Math.min(inside, 0);
}

/** Hladké minimum: spojí dvě tělesa a v místě styku vytvoří zaoblený přechod. */
function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Vzdálenost k celému tělu, spočtená jen z vybraných (blízkých) těles. */
export function bodyDistance(list, x, y, z) {
  let d = Infinity;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const di = shapeDistance(s, x, y, z);
    d = d === Infinity ? di : smin(d, di, s.k);
  }
  return d;
}

/** Trubka (žebro, chrupavka, klíční kost): řetěz kuželů s plynule se měnícím poloměrem. */
function tubeDistance(s, x, y, z) {
  const P = s.p, r = s.r;
  let best = 1e9;
  for (let i = 0; i < r.length - 1; i++) {
    const ax = P[3 * i], ay = P[3 * i + 1], az = P[3 * i + 2];
    const bx = P[3 * i + 3] - ax, by = P[3 * i + 4] - ay, bz = P[3 * i + 5] - az;
    const px = x - ax, py = y - ay, pz = z - az;
    // Rychlý odhad: bod daleko od úsečky přeskočit.
    const l2 = bx * bx + by * by + bz * bz || 1e-12;
    const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l2));
    const qx = px - bx * h, qy = py - by * h, qz = pz - bz * h;
    const d = Math.sqrt(qx * qx + qy * qy + qz * qz) - (r[i] + (r[i + 1] - r[i]) * h);
    if (d < best) best = d;
  }
  return best;
}
