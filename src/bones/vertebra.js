/**
 * Procedurální obratle, meziobratlové ploténky a kost křížová.
 *
 * Obratel se skládá z několika jednoduchých těles, která se hladce spojí
 * (vzdálenostní pole, viz sdf.js): tělo obratle (zaoblený eliptický válec),
 * dvě pediklové „nožky“, dvě laminy uzavírající páteřní kanál, trnový
 * výběžek dozadu, dva příčné výběžky do stran a kloubní výběžky nahoru/dolů.
 *
 * Místní souřadnice: počátek ve středu těla obratle, Y nahoru, Z dopředu
 * (k břichu), X do strany. Rozměry v milimetrech pro dospělého muže
 * (výška 175,5 cm); násobí se měřítkem postavy.
 *
 * Rozměry jsou přibližné hodnoty podle morfometrických studií obratlů
 * (Panjabi a kol. 1991–1992 a souhrnné atlasy), mezi tabulkovými obratli
 * se plynule interpolují. Hodnoty jsou průměry, ne konkrétní člověk.
 */

// Klíčové obratle. bw/bd/bh = polovina šířky/hloubky/výšky těla,
// cw/cd = polovina šířky a hloubka kanálu, pl/pr = délka a poloměr pediklu,
// sp/ang/r1/r2 = trnový výběžek (délka, sklon dolů ve stupních, poloměry),
// tx/tz/tr = příčný výběžek (dosah do strany, posun dozadu, poloměr), disc = výška ploténky pod obratlem.
const KEY = [
  { i: 2, bw: 8.0, bd: 7.5, bh: 6.5, cw: 11.5, cd: 13, pl: 5.0, pr: 2.5, sp: 14, ang: 20, r1: 3.0, r2: 2.2, tx: 25, tz: 2, tr: 3.0, disc: 5.0 },
  { i: 6, bw: 11.5, bd: 8.0, bh: 7.0, cw: 11.0, cd: 13, pl: 5.5, pr: 3.0, sp: 30, ang: 25, r1: 3.5, r2: 3.0, tx: 33, tz: -2, tr: 3.5, disc: 5.0 },
  { i: 7, bw: 13.0, bd: 8.5, bh: 7.5, cw: 9.5, cd: 13, pl: 7.0, pr: 3.5, sp: 33, ang: 35, r1: 3.5, r2: 3.0, tx: 35, tz: -10, tr: 4.5, disc: 4.0 },
  { i: 12, bw: 14.5, bd: 13.0, bh: 9.5, cw: 8.0, cd: 14, pl: 8.0, pr: 3.5, sp: 38, ang: 60, r1: 3.5, r2: 3.0, tx: 30, tz: -15, tr: 5.0, disc: 5.0 },
  { i: 18, bw: 19.0, bd: 15.0, bh: 12.0, cw: 11.0, cd: 15, pl: 8.0, pr: 4.0, sp: 30, ang: 25, r1: 5.0, r2: 4.0, tx: 25, tz: -14, tr: 4.5, disc: 8.0 },
  { i: 19, bw: 20.0, bd: 16.0, bh: 12.5, cw: 11.5, cd: 16, pl: 8.0, pr: 4.5, sp: 30, ang: 10, r1: 7.0, r2: 5.0, tx: 32, tz: -10, tr: 4.0, disc: 9.0 },
  { i: 23, bw: 24.0, bd: 17.0, bh: 13.0, cw: 13.0, cd: 15, pl: 7.0, pr: 6.0, sp: 26, ang: 5, r1: 6.0, r2: 5.0, tx: 40, tz: -8, tr: 5.5, disc: 11.0 },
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
  for (const key of Object.keys(a)) if (key !== 'i') p[key] = a[key] + (b[key] - a[key]) * u;
  if (i === 0) Object.assign(p, { bh: 5, tx: 38, disc: 2 }); // atlas: prstenec bez těla, široký
  if (i === 1) Object.assign(p, { bh: 7.5, sp: 25, r1: 4.5, r2: 4, disc: 5 }); // čepovec: mohutný trn, zub nahoru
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

/** Vzdálenost (mm) bodu v místních souřadnicích k obratli s parametry p. */
export function vertebraDistance(p, x, y, z) {
  const k = 1.6; // zaoblení spojů uvnitř obratle (mm)
  const back = -p.bd; // zadní stěna těla
  const pedEnd = back - p.pl;
  const px = p.cw + p.pr * 0.6; // pedikly leží po stranách kanálu
  const canalBack = back - p.cd;
  let d;
  if (p.kind === 'atlas') {
    // Atlas: prstenec kolem kanálu a zubu čepovce, bez těla obratle.
    d = ellRing(x, y, z, p.cw + 4, (p.cd + p.bd + 4) / 2, (back - p.cd + p.bd) / 2 + 2, 3.2);
  } else {
    d = ellCyl(x, y, z, p.bw, p.bd, p.bh, Math.min(2.5, p.bh * 0.35));
    if (p.kind === 'axis') d = smin(d, capsule(x, y, z, [0, p.bh, 1], [0, p.bh + 14, 1], 4.5), k); // zub (dens)
    // Pedikly a laminy uzavírají páteřní kanál.
    for (const s of [-1, 1]) {
      d = smin(d, capsule(x, y, z, [s * px, 0, back + 2], [s * px, 0, pedEnd], p.pr), k);
      d = smin(d, capsule(x, y, z, [s * px, 0, pedEnd], [0, -p.bh * 0.15, canalBack], p.pr * 0.85), k);
    }
  }
  // Trnový výběžek: dozadu a šikmo dolů.
  const ang = (p.ang * Math.PI) / 180;
  const spStart = [0, -p.bh * 0.15, canalBack + 1];
  const spEnd = [0, spStart[1] - p.sp * Math.sin(ang), spStart[2] - p.sp * Math.cos(ang)];
  d = smin(d, roundCone(x, y, z, spStart, spEnd, p.r1, p.r2), k);
  // Příčné výběžky a kloubní výběžky (sloupky nahoru a dolů za pedikly).
  for (const s of [-1, 1]) {
    const base = [s * px, 0, p.kind === 'atlas' ? -4 : pedEnd + 1];
    d = smin(d, roundCone(x, y, z, base, [s * p.tx, 0, base[2] + p.tz], p.tr * 1.15, p.tr), k);
    if (p.kind !== 'atlas') {
      d = smin(d, capsule(x, y, z, [s * px * 1.05, -p.bh * 0.9, pedEnd - 1], [s * px * 1.05, p.bh * 0.9, pedEnd - 1], p.pr * 0.95), k);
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
  // p.h výška, p.w polovina šířky nahoře, p.d polovina tloušťky
  const t = Math.min(1, Math.max(0, -y / p.h));
  const w = p.w * (1 - 0.8 * t), dz = -p.h * 0.35 * t * t; // zúžení a stočení dozadu
  let d = ellCyl(x, y + p.h / 2, z - dz, w, p.d * (1 - 0.4 * t), p.h / 2, 3);
  // Kostrč: malý kužel pod koncem křížové kosti.
  d = smin(d, roundCone(x, y, z, [0, -p.h, -p.h * 0.35], [0, -p.h - 25, -p.h * 0.3], 5, 2.5), 3);
  return d;
}

/** Obálka obratle (mm, místní souřadnice) pro rychlé vyhledávání. */
export function vertebraBounds(p) {
  const ang = (p.ang * Math.PI) / 180;
  const zMin = -p.bd - p.cd - p.sp * Math.cos(ang) - p.r1 - 2;
  const yMin = -p.bh - p.sp * Math.sin(ang) - p.r1 - 2;
  const yMax = p.bh + (p.kind === 'axis' ? 20 : 2) + p.pr;
  const xMax = Math.max(p.tx + p.tr * 1.2, p.bw, p.cw + 8) + 2;
  return { min: [-xMax, yMin, zMin], max: [xMax, yMax, p.bd + 3] };
}
