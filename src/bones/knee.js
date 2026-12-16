import { smin, ellipsoid, capsule, addCapsule } from './shapes.js';

/**
 * Lýtková kost (fibula) a kolenní kloub: čéška (patella) a menisky.
 *
 * Místní souřadnice v mm (levá noha, pravá se zrcadlí přes side = −1):
 * počátek ve středu kolenní štěrbiny (horní plocha holenní kosti),
 * Y nahoru, Z dopředu, +X do strany (ven).
 *
 * Lýtková kost je štíhlá kost na zevní straně bérce. Hlavice leží vzadu
 * zevně pod zevním kondylem holenní kosti (asi 2 cm pod kloubní plochou),
 * dřík má průměr kolem 12–15 mm a dole tvoří zevní kotník, který sahá
 * asi o 1 cm níž než vnitřní kotník holenní kosti. Šablona je pro bérec
 * dlouhý 423 mm (dospělý muž) a natahuje se podle délky bérce.
 *
 * Čéška je plochá trojúhelníková kost asi 45 × 45 × 22 mm s hrotem dolů,
 * leží v natažené noze nad žlábkem stehenní kosti. Menisky jsou dva
 * chrupavčité prstence ve tvaru C (vnitřní) a téměř O (zevní) na horní
 * ploše holenní kosti kolem míst, kde se dotýkají kondyly stehenní kosti;
 * zvenku vysoké asi 6 mm, dovnitř se ztenčují.
 * Zdroje: učebnicová anatomie (Gray's Anatomy), rozměry čéšky a menisků
 * podle běžných morfometrických studií.
 */

export const FIBULA = { L: 423 };

/** Lýtková kost, šablona: kolenní štěrbina v počátku, kotník v (0, −L, 0). */
export function fibulaDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  const L = p.L;
  const k = 4;
  // Hlavice se hrotem (apex) nahoru, pod zevním kondylem holenní kosti.
  let d = ellipsoid(x, y, z, [34, -24, -18], [11.5, 12.5, 11.5]);
  d = addCapsule(d, k, x, y, z, [36, -18, -20], [37, -9, -21], 6, 3.5);
  // Krček a dřík (spojené bez zaoblení, aby ve spojích nebyly prstence).
  const a = [33, -34, -17], b = [30, -0.45 * L, -12], c = [27, -0.8 * L, -9], e = [27, -L + 8, -9];
  let sh = capsule(x, y, z, a, b, 7, 6.2);
  sh = Math.min(sh, capsule(x, y, z, b, c, 6.2, 6.8));
  sh = Math.min(sh, capsule(x, y, z, c, e, 6.8, 9));
  d = smin(d, sh, k);
  // Zevní kotník: zploštělý, sahá pod kloubní plochu kotníku.
  d = smin(d, ellipsoid(x, y, z, [28, -L - 6, -10], [8.5, 24, 13]), 6);
  return d;
}

export function fibulaBounds(p) {
  const s = p.side || 1;
  const lo = 8, hi = 55;
  return { min: [s > 0 ? lo : -hi, -p.L - 36, -40], max: [s > 0 ? hi : -lo, 0, 12] };
}

/** Čéška: střed v počátku, hrot míří dolů, zadní plocha k −Z. */
export function patellaDistance(p, x, y, z) {
  // p.w, p.h polovina šířky a výšky, p.t polovina tloušťky
  let d = ellipsoid(x, y, z, [0, 3, 0], [p.w, p.h * 0.8, p.t]);
  d = smin(d, capsule(x, y, z, [0, -2, 0], [0, -p.h + 4, 1], p.t * 0.85, 4), 6);
  // Zadní kloubní plocha s hřebenem uprostřed (dvě mělké plošky).
  d = Math.max(d, -(z + p.t * 0.75 - Math.abs(x) * 0.18));
  return d;
}
export function patellaBounds(p) {
  return { min: [-p.w - 4, -p.h - 4, -p.t - 4], max: [p.w + 4, p.h + 4, p.t + 4] };
}

/** Oba menisky jedné nohy na horní ploše holenní kosti (počátek = střed štěrbiny). */
export function meniscusDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  let d = 1e9;
  // [střed X, velký poloměr, protažení dopředu-dozadu, poloviční úhel otvoru (°)]
  for (const [cx, R, ez, gap] of [[-p.cx, p.R * 1.05, 1.25, 40], [p.cx, p.R * 0.95, 1.05, 22]]) {
    const dx = x - cx, dz = (z + 3) / ez;
    const rr = Math.sqrt(dx * dx + dz * dz);
    // Klínový průřez: zvenku vyšší (h), dovnitř se ztenčuje.
    const u = Math.min(1, Math.max(0, (rr - (R - p.wid)) / p.wid)); // 0 uvnitř, 1 zvenku
    const hh = 1.2 + (p.h - 2.8 - 1.2) * u; // výška bez zaoblení (to přidá 1,4 mm nahoře i dole)
    const qr = Math.abs(rr - (R - p.wid / 2)) - p.wid / 2;
    const qy = Math.abs(y - 1.4 - hh / 2) - hh / 2;
    let m = Math.sqrt(Math.max(qr, 0) ** 2 + Math.max(qy, 0) ** 2) + Math.min(Math.max(qr, qy), 0) - 1.4;
    // Otvor tvaru C směrem ke středu kolena (rohy se upínají ke kosti).
    const toward = cx < 0 ? 1 : -1; // vnitřní meniskus se otevírá ven ke středu (+X)
    const ang = Math.atan2(dz, dx * toward) * (180 / Math.PI);
    if (Math.abs(ang) < gap) {
      const cut = (gap - Math.abs(ang)) * (Math.PI / 180) * rr;
      m = Math.max(m, cut);
    }
    d = Math.min(d, m);
  }
  return d;
}
export function meniscusBounds(p) {
  const X = p.cx + p.R * 1.1 + 4, Z = p.R * 1.4 + 6;
  return { min: [-X, -2, -Z - 3], max: [X, p.h + 3, Z] };
}
