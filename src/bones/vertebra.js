/**
 * Procedurální obratle, meziobratlové ploténky a kost křížová.
 *
 * Obratel se skládá z několika jednoduchých těles, která se hladce spojí
 * (vzdálenostní pole, viz sdf.js): tělo obratle (eliptický válec se zúženým
 * pasem), dvě pediklové „nožky“, dvě ploché laminy uzavírající páteřní kanál,
 * trnový výběžek dozadu, dva příčné výběžky do stran a kloubní výběžky nahoru
 * a dolů. Výběžky jsou zploštělé destičky, ne válce: trnový výběžek je
 * z boku vysoký a ze zadu tenký, bederní příčné výběžky jsou tenké pásky,
 * hrudní příčné výběžky mají kyjovitý konec (kloub pro žebro). Krční obratle
 * mají v příčných výběžcích otvor pro tepnu a rozeklaný konec trnu (C2–C6).
 *
 * Místní souřadnice: počátek ve středu těla obratle, Y nahoru, Z dopředu
 * (k břichu), X do strany. Rozměry v milimetrech pro dospělého muže
 * (výška 175,5 cm); násobí se měřítkem postavy.
 *
 * Zdroje rozměrů (průměry): Panjabi a kol. 1991 (hrudní a bederní obratle),
 * metaanalýza bederních obratlů 1481 jedinců (PMC11624215: kanál, pedikly,
 * rozpětí příčných výběžků 68–86 mm), morfometrie hrudní páteře
 * (PMC3047895: šířka těl 24–37 mm, pedikly, sklon trnů až 59° u Th6).
 */

// Klíčové obratle (poloviční rozměry v mm, kromě délek a úhlů):
//   bw/bd/bh  tělo: polovina šířky, hloubky, výšky
//   cw/cd     páteřní kanál: polovina šířky, hloubka
//   ph/pt/pl  pedikl: polovina výšky, polovina šířky, délka
//   lh/lt     lamina: polovina výšky, polovina tloušťky
//   sp/ang    trnový výběžek: délka, sklon dolů (°)
//   sh1/sh2, st1/st2   jeho polovina výšky a tloušťky u kořene / na konci
//   tx/tz/ty  příčný výběžek: konec od osy do strany, posun dozadu(−)/dopředu(+), nahoru
//   th1/th2, tt1/tt2   jeho polovina výšky a předozadní tloušťky u kořene / na konci
//   ah        kloubní výběžky: přesah nad / pod tělo
//   disc      výška ploténky pod obratlem
const KEY = [
  { i: 2, bw: 8.0, bd: 7.5, bh: 6.5, cw: 12.0, cd: 14, ph: 3.5, pt: 2.5, pl: 5.0, lh: 4.5, lt: 1.8, sp: 14, ang: 20, sh1: 3.5, sh2: 3.0, st1: 2.0, st2: 2.4, tx: 26, tz: 3, ty: 0, th1: 3.2, th2: 2.6, tt1: 5.0, tt2: 3.5, ah: 3, disc: 5.0 },
  { i: 6, bw: 11.5, bd: 8.0, bh: 7.0, cw: 11.5, cd: 13.5, ph: 3.8, pt: 3.0, pl: 5.5, lh: 5.0, lt: 2.0, sp: 30, ang: 25, sh1: 4.0, sh2: 3.5, st1: 2.4, st2: 3.4, tx: 35, tz: -2, ty: 0, th1: 3.5, th2: 3.2, tt1: 4.0, tt2: 3.2, ah: 3.5, disc: 5.0 },
  { i: 7, bw: 14.0, bd: 8.5, bh: 7.5, cw: 10.0, cd: 14, ph: 4.5, pt: 3.5, pl: 7.0, lh: 6.0, lt: 2.4, sp: 34, ang: 35, sh1: 3.8, sh2: 3.2, st1: 2.4, st2: 3.4, tx: 37, tz: -10, ty: 1, th1: 4.0, th2: 4.8, tt1: 3.8, tt2: 4.6, ah: 4, disc: 4.0 },
  { i: 12, bw: 13.5, bd: 13.0, bh: 9.5, cw: 8.0, cd: 14, ph: 6.0, pt: 2.5, pl: 7.0, lh: 8.0, lt: 2.5, sp: 38, ang: 58, sh1: 3.6, sh2: 3.0, st1: 2.3, st2: 3.2, tx: 31, tz: -12, ty: 2, th1: 4.5, th2: 5.0, tt1: 3.8, tt2: 4.8, ah: 4, disc: 5.0 },
  { i: 18, bw: 18.0, bd: 15.0, bh: 12.0, cw: 9.5, cd: 16, ph: 8.0, pt: 4.0, pl: 7.5, lh: 10.0, lt: 3.0, sp: 30, ang: 20, sh1: 5.5, sh2: 7.5, st1: 3.0, st2: 3.4, tx: 24, tz: -9, ty: 1, th1: 4.0, th2: 3.8, tt1: 3.4, tt2: 3.6, ah: 5, disc: 8.0 },
  { i: 19, bw: 20.5, bd: 15.5, bh: 12.5, cw: 11.0, cd: 16, ph: 7.6, pt: 3.8, pl: 8.0, lh: 11.0, lt: 3.2, sp: 28, ang: 8, sh1: 7.0, sh2: 10.5, st1: 3.0, st2: 3.5, tx: 34, tz: -4, ty: 0, th1: 3.6, th2: 3.0, tt1: 2.6, tt2: 2.2, ah: 6, disc: 9.0 },
  { i: 21, bw: 23.0, bd: 17.0, bh: 13.4, cw: 11.3, cd: 15, ph: 7.2, pt: 4.9, pl: 8.0, lh: 12.0, lt: 3.5, sp: 30, ang: 5, sh1: 7.5, sh2: 11.5, st1: 3.2, st2: 4.0, tx: 42, tz: -3, ty: 0, th1: 4.0, th2: 3.0, tt1: 2.6, tt2: 2.2, ah: 6, disc: 10.0 },
  { i: 23, bw: 25.0, bd: 17.5, bh: 13.4, cw: 13.0, cd: 15, ph: 7.3, pt: 7.0, pl: 7.0, lh: 11.0, lt: 3.8, sp: 24, ang: 0, sh1: 6.5, sh2: 9.0, st1: 3.2, st2: 3.6, tx: 43, tz: -2, ty: 0, th1: 6.0, th2: 4.5, tt1: 5.0, tt2: 3.5, ah: 6, disc: 11.0 },
];

/** Názvy obratlů shora: C1–C7, Th1–Th12, L1–L5. */
export const VERTEBRA_NAMES = [
  ...Array.from({ length: 7 }, (_, i) => `C${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `Th${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `L${i + 1}`),
];

/** Parametry obratle číslo i (0 = C1 … 23 = L5) v milimetrech. */
export function vertebraParams(i) {
  const k = Math.max(2, i); // C1 a C2 vychází z C3 a mají vlastní úpravy
  let a = KEY[0], b = KEY[KEY.length - 1];
  for (let j = 0; j < KEY.length - 1; j++) if (KEY[j].i <= k && k <= KEY[j + 1].i) { a = KEY[j]; b = KEY[j + 1]; break; }
  const u = b.i === a.i ? 0 : (k - a.i) / (b.i - a.i);
  const p = { i, kind: i === 0 ? 'atlas' : i === 1 ? 'axis' : 'vertebra' };
  for (const key of Object.keys(a)) if (key !== 'i') p[key] = +(a[key] + (b[key] - a[key]) * u).toFixed(3);
  p.cervical = i <= 6 ? 1 : 0; // otvor pro tepnu v příčném výběžku
  p.bifid = i >= 1 && i <= 5 ? 1 : 0; // rozeklaný konec trnu (C2–C6)
  // Atlas: prstenec bez těla s mohutnými postranními hmotami a dlouhými příčnými výběžky.
  if (i === 0) Object.assign(p, { bh: 5, cw: 14, tx: 38, tz: 0, th1: 4, th2: 4, tt1: 5, tt2: 4.5, sp: 6, sh1: 3, sh2: 3, st1: 2.5, st2: 2.5, disc: 2 });
  // Čepovec: zub (dens) nahoru, mohutný rozeklaný trn, krátké příčné výběžky.
  if (i === 1) Object.assign(p, { bh: 7.5, sp: 22, ang: 22, sh1: 5.5, sh2: 5.5, st1: 3.5, st2: 4.0, tx: 24, disc: 5 });
  return p;
}

// ---------- Vzdálenostní pole (mm, místní souřadnice) ----------
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
function capsule(x, y, z, a, b, r) {
  const pax = x - a[0], pay = y - a[1], paz = z - a[2];
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  return len(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}
/** Kužel se zaoblenými konci (poloměr r1 u a, r2 u b). */
function roundCone(x, y, z, a, b, r1, r2) {
  const pax = x - a[0], pay = y - a[1], paz = z - a[2];
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / l2));
  return len(pax - bax * h, pay - bay * h, paz - baz * h) - (r1 + (r2 - r1) * h);
}
/** Zaoblený eliptický válec: poloosy w (X) a d (Z), polovina výšky h, zaoblení hran rr. */
function ellCyl(x, y, z, w, d, h, rr) {
  const W = w - rr, D = d - rr, Hh = h - rr;
  const q = Math.sqrt((x / W) ** 2 + (z / D) ** 2);
  const e = (q - 1) * Math.min(W, D);
  const v = Math.abs(y) - Hh;
  return Math.sqrt(Math.max(e, 0) ** 2 + Math.max(v, 0) ** 2) + Math.min(Math.max(e, v), 0) - rr;
}
/** Eliptický prstenec v rovině XZ (atlas). */
function ellRing(x, y, z, w, d, cz, r) {
  const q = Math.sqrt((x / w) ** 2 + ((z - cz) / d) ** 2);
  const e = (q - 1) * Math.min(w, d);
  return Math.sqrt(e * e + y * y) - r;
}
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * Zploštělá destička podél úsečky a→b (zaoblený kvádr, který se k b zužuje).
 * up určuje směr „výšky“ průřezu (h1→h2), třetí směr je tloušťka (t1→t2).
 */
function plate(x, y, z, a, b, up, h1, h2, t1, t2) {
  let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const L = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6;
  ux /= L; uy /= L; uz /= L;
  const du = up[0] * ux + up[1] * uy + up[2] * uz;
  let vx = up[0] - du * ux, vy = up[1] - du * uy, vz = up[2] - du * uz;
  const lv = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
  vx /= lv; vy /= lv; vz /= lv;
  const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const pu = px * ux + py * uy + pz * uz, pv = px * vx + py * vy + pz * vz, pw = px * wx + py * wy + pz * wz;
  const s = Math.min(1, Math.max(0, pu / L));
  const h = h1 + (h2 - h1) * s, t = t1 + (t2 - t1) * s;
  const r = Math.min(h, t) * 0.85;
  const qx = Math.abs(pu - L / 2) - L / 2, qy = Math.abs(pv) - h + r, qz = Math.abs(pw) - t + r;
  const ax = qx > 0 ? qx : 0, ay = qy > 0 ? qy : 0, az = qz > 0 ? qz : 0;
  const inside = qx > qy ? (qx > qz ? qx : qz) : (qy > qz ? qy : qz);
  return Math.sqrt(ax * ax + ay * ay + az * az) + (inside < 0 ? inside : 0) - r;
}
const UP = [0, 1, 0], SIDE = [1, 0, 0];
/**
 * Přidá destičku k poli d hladkým sjednocením (k). Je-li bod od destičky
 * zjevně daleko (podle obalové koule), výpočet se přeskočí: výsledek by byl
 * stejně d. Tím se výpočet obratle zrychlí několikrát.
 */
function addPlate(d, k, x, y, z, a, b, up, h1, h2, t1, t2) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
  const hx = (b[0] - a[0]) / 2, hy = (b[1] - a[1]) / 2, hz = (b[2] - a[2]) / 2;
  const h = h1 > h2 ? h1 : h2, t = t1 > t2 ? t1 : t2;
  const R = Math.sqrt(hx * hx + hy * hy + hz * hz + h * h + t * t);
  const dist = Math.sqrt((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2) - R;
  if (dist >= d + k) return d;
  return smin(d, plate(x, y, z, a, b, up, h1, h2, t1, t2), k);
}

/** Vzdálenost (mm) bodu v místních souřadnicích k obratli s parametry p. */
export function vertebraDistance(p, x, y, z) {
  const k = 2.0; // zaoblení spojů uvnitř obratle (mm)
  const back = -p.bd; // zadní stěna těla
  const pedEnd = back - p.pl; // konec pediklu = začátek laminy
  const px = p.cw + p.pt * 0.6; // pedikly leží po stranách kanálu
  const canalBack = back - p.cd; // zadní okraj kanálu, kořen trnu
  let d;
  if (p.kind === 'atlas') {
    // Atlas: přední a zadní oblouk kolem kanálu a zubu čepovce, bez těla,
    // po stranách mohutné postranní hmoty s kloubními jamkami pro lebku.
    const cz = (back - p.cd + p.bd) / 2 + 2;
    d = ellRing(x, y, z, p.cw + 2, (p.cd + p.bd + 4) / 2, cz, 2.8);
    for (const s of [-1, 1]) d = smin(d, ellCyl(x - s * (p.cw + 1), y, z - cz - 3, 6, 9, 6, 2.5), k);
  } else {
    // Tělo se zúženým pasem (uprostřed asi o 7 % užší než u plotének).
    const waist = 0.93 + 0.07 * Math.min(1, (y / p.bh) ** 2);
    d = ellCyl(x / waist, y, z / waist, p.bw, p.bd, p.bh, Math.min(2.5, p.bh * 0.35)) * waist;
    if (p.kind === 'axis') d = smin(d, capsule(x, y, z, [0, p.bh, 1], [0, p.bh + 14, 0], 4.5), k); // zub (dens)
    for (const s of [-1, 1]) {
      // Pedikl (krátký, z boku vyšší než širší) a lamina (plochá destička k trnu).
      d = addPlate(d, k, x, y, z, [s * px, 0, back + 2], [s * px, 0, pedEnd], UP, p.ph, p.ph, p.pt, p.pt);
      d = addPlate(d, k, x, y, z, [s * px, 0, pedEnd], [0, -p.bh * 0.1, canalBack], UP, p.lh, p.lh * 0.9, p.lt, p.lt);
      // Kloubní výběžky: horní míří nahoru, dolní (víc vzadu a uvnitř) dolů.
      const at = p.cervical ? 4.2 : 3.3; // předozadní tloušťka (krční: mohutný kloubní sloupec)
      d = addPlate(d, k, x, y, z, [s * px, p.bh * 0.1, pedEnd + 1], [s * (px + 0.5), p.bh + p.ah, pedEnd - 0.5], SIDE, p.pt + 1.5, p.pt + 1.5, at, at * 0.9);
      d = addPlate(d, k, x, y, z, [s * (px - 1), -p.bh * 0.1, pedEnd - 2], [s * (px - 1.5), -p.bh - p.ah, pedEnd - 3], SIDE, p.pt + 1.5, p.pt + 1.2, at, at * 0.9);
    }
  }
  // Trnový výběžek: dozadu a šikmo dolů, z boku vysoký, zezadu tenký.
  const ang = (p.ang * Math.PI) / 180;
  const sp0 = [0, -p.bh * 0.1, canalBack + 1.5];
  const spEnd = [0, sp0[1] - p.sp * Math.sin(ang), sp0[2] - p.sp * Math.cos(ang)];
  if (p.bifid) {
    // C2–C6: trn se na konci rozdvojuje.
    const mid = sp0.map((v, i) => v + (spEnd[i] - v) * 0.6);
    d = addPlate(d, k, x, y, z, sp0, mid, UP, p.sh1, p.sh2, p.st1, p.st1);
    for (const s of [-1, 1]) {
      d = addPlate(d, k, x, y, z, mid, [s * 3.5, spEnd[1], spEnd[2]], UP, p.sh2, p.sh2 * 0.9, p.st1, p.st2);
    }
  } else {
    d = addPlate(d, k, x, y, z, sp0, spEnd, UP, p.sh1, p.sh2, p.st1, p.st2);
  }
  // Příčné výběžky. U krčních obratlů vycházejí z boku těla a mají otvor pro tepnu.
  for (const s of [-1, 1]) {
    const base = p.kind === 'atlas' ? [s * (p.cw + 1), 0, (back - p.cd + p.bd) / 2 + 3]
      : p.cervical ? [s * px, 0, back + 2] : [s * px, 0, pedEnd + 1];
    const tip = [s * p.tx, p.ty, base[2] + p.tz];
    d = addPlate(d, k, x, y, z, base, tip, UP, p.th1, p.th2, p.tt1, p.tt2);
    if (p.cervical && p.i <= 5) {
      // Otvor v příčném výběžku (foramen transversarium), svisle skrz.
      const hx = base[0] + s * (p.kind === 'atlas' ? 9 : 5.5);
      const hole = Math.sqrt((x - hx) ** 2 + (z - base[2]) ** 2) - 2.6;
      d = Math.max(d, -hole);
    }
  }
  return d;
}

/** Meziobratlová ploténka: plochý zaoblený eliptický válec (mm). */
export function discDistance(p, x, y, z) {
  return ellCyl(x, y, z, p.w, p.d, p.h, Math.min(1.5, p.h * 0.45));
}

/**
 * Kost křížová (sacrum) a kostrč: trojúhelníkový klín, který se zužuje dolů
 * a stáčí dozadu. Počátek ve středu horní plochy (navazuje na ploténku L5/S1).
 */
export function sacrumDistance(p, x, y, z) {
  // p.h výška, p.w polovina šířky nahoře, p.d polovina tloušťky.
  // Horní část (S1–S3) s křídly (alae), dolní část se zužuje a stáčí dopředu.
  const up = [1, 0, 0];
  const mid = [0, -p.h * 0.55, p.h * 0.06];
  let d = plate(x, y, z, [0, -p.d * 0.6, -2], mid, up, p.w, p.w * 0.55, p.d, p.d * 0.75);
  d = smin(d, plate(x, y, z, [0, -p.h * 0.4, p.h * 0.02], [0, -p.h, p.h * 0.3], up, p.w * 0.62, p.w * 0.2, p.d * 0.78, p.d * 0.45), 6);
  // Horní plocha S1 (navazuje na ploténku) jako nízký eliptický válec.
  d = smin(d, ellCyl(x, y + 6, z - 3, 24, 17, 6, 2.5), 4);
  // Kostrč: malý kužel pod koncem křížové kosti, míří dopředu dolů.
  d = smin(d, roundCone(x, y, z, [0, -p.h + 3, p.h * 0.3], [0, -p.h - 20, p.h * 0.48], 5, 2.5), 3);
  return d;
}

/** Obálka obratle (mm, místní souřadnice) pro rychlé vyhledávání. */
export function vertebraBounds(p) {
  const ang = (p.ang * Math.PI) / 180;
  const canalBack = -p.bd - p.cd;
  const zMin = Math.min(canalBack - p.sp * Math.cos(ang), -p.bd - p.pl + p.tz) - Math.max(p.sh2, p.st2, p.tt2) - 4;
  const yMin = Math.min(-p.bh - p.ah, -p.bh * 0.1 - p.sp * Math.sin(ang) - p.sh2) - 4;
  const yMax = p.bh + (p.kind === 'axis' ? 20 : p.ah) + 4;
  const xMax = Math.max(p.tx + Math.max(p.th2, p.tt2), p.bw, p.cw + 10) + 4;
  return { min: [-xMax, yMin, zMin], max: [xMax, yMax, Math.max(p.bd, 8) + 4] };
}
