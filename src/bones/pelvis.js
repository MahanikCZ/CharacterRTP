import { smin, ellipsoid, addCapsule, addPlate, capsule, triangle } from './shapes.js';

/**
 * Procedurální pánev: obě kosti pánevní (os coxae), každá srostlá ze tří
 * částí: kost kyčelní (ilium, „lopata“ s hřebenem), kost sedací (ischium,
 * s hrbolem, na kterém sedíme) a kost stydká (pubis, vpředu spojená
 * sponou). Kost křížová patří k páteři a pánevní kosti se k ní připojují
 * v křížokyčelních kloubech.
 *
 * Místní souřadnice v mm: počátek uprostřed mezi středy kyčelních kloubů,
 * Y nahoru, Z dopředu, X do strany. Obě strany jsou souměrné (počítá se s |x|).
 * Tvar je dán body (landmarky), které spočítá kostra z rozměrů postavy
 * a z polohy kosti křížové (pelvisLandmarks).
 *
 * Kyčelní jamka (acetabulum) je polokoule otevřená do strany, dolů a dopředu
 * (sklon 45°, anteverze asi 18°), hlavice stehenní kosti v ní sedí s mezerou
 * na chrupavku.
 *
 * Rozdíly muž / žena (učebnicové): ženská pánev je širší a nižší, vchod je
 * kulatější, lopaty kyčelních kostí víc rozevřené, sedací hrboly dál od sebe
 * (asi 135 mm proti 110 mm), podsponový úhel tupý (80–90° proti 50–60°),
 * spona nižší a sedací trny méně vystupují dovnitř.
 */

/**
 * Body pánve v mm pro postavu. hx = polovina vzdálenosti kyčelních kloubů,
 * cw = polovina šířky hřebenů, hr = poloměr hlavice, sac = funkce, která
 * převede bod kosti křížové (místní mm) do souřadnic pánve, fem = 0 muž, 1 žena.
 */
export function pelvisLandmarks({ hx, cw, hr, sac, fem = 0, height = 1 }) {
  const r1 = (v) => Math.round(v * 10) / 10;
  const P = (x, y, z) => [r1(x), r1(y), r1(z)];
  const L = (q) => P(...q);
  const crestTop = 102 * height - 8 * fem;
  return {
    hx: r1(hx), hr: r1(hr), fem,
    A: P(hx, 0, 0),
    // Kost kyčelní: přední horní trn, hřeben (tuberculum, vrchol, zadní část), zadní trny.
    ASIS: P(cw * 0.86, 62 * height, 36),
    AIIS: P(hx + 12, 30 * height, 32),
    C1: P(cw * 0.98, 88 * height, 14),
    C2: P(cw, crestTop, -16),
    C3: P(cw * 0.82, crestTop - 6, -48),
    PSIS: L(sac(38, -32, -30)),
    PIIS: L(sac(40, -58, -22)),
    SI1: L(sac(46, -12, -6)),
    SI2: L(sac(40, -62, -10)),
    // Velký sedací zářez, sedací trn, sedací hrob.
    GSN: P(hx - 28 + 6 * fem, 6, -52 - 4 * fem),
    IS: P(hx - 40 + 6 * fem, -32, -40),
    IT: P(hx - 28 + 8 * fem, -98 * height, -30),
    // Kost stydká: horní rameno k soně, spona, dolní rameno k sedací kosti.
    PE: P(hx - 22, -6, 24),
    PS1: P(4, -14, 50),
    PS2: P(4, -14 - (44 - 10 * fem), 42),
    RAM: P(24 + 14 * fem, -88 * height, 16),
    IF: P(cw * 0.72, 62 * height, -14),
  };
}

/** Vzdálenost (mm) k oběma pánevním kostem. */
export function pelvisDistance(p, x0, y, z) {
  const x = Math.abs(x0);
  const k = 4;
  const { A, hr } = p;
  // Lopata kyčelní kosti: tenká plocha složená z trojúhelníků kolem středu IF,
  // na okrajích zesílená (hřeben, přední a zadní okraj).
  const rim = [p.AIIS, p.ASIS, p.C1, p.C2, p.C3, p.PSIS, p.PIIS, p.SI2, p.GSN, A];
  let d = 1e9;
  const mx = p.IF;
  const dc = Math.sqrt((x - mx[0]) ** 2 + (y - mx[1]) ** 2 + (z - mx[2]) ** 2);
  if (dc < 160) {
    // Trojúhelníky se slévají hladce, aby lopata nebyla hranatá.
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i], b = rim[(i + 1) % rim.length];
      d = smin(d, triangle(x, y, z, p.IF, a, b) - 3.2, 10);
    }
  } else d = dc - 150;
  // Hřeben kosti kyčelní (od předního horního trnu dozadu).
  // Navazující kusy hřebene se spojují bez zaoblení (jinak by ve spojích
  // vznikly hrbolky), k lopatě se pak připojí hladce.
  let crest = capsule(x, y, z, p.ASIS, p.C1, 5, 7);
  crest = Math.min(crest, capsule(x, y, z, p.C1, p.C2, 7, 6));
  crest = Math.min(crest, capsule(x, y, z, p.C2, p.C3, 6, 6.5));
  crest = Math.min(crest, capsule(x, y, z, p.C3, p.PSIS, 6.5, 7));
  d = smin(d, crest, k);
  // Přední okraj (trny nad jamkou) a zadní okraj ke křížové kosti.
  d = addCapsule(d, k, x, y, z, p.ASIS, p.AIIS, 5, 5.5);
  d = addCapsule(d, k, x, y, z, p.AIIS, [A[0], A[1] + hr * 0.6, A[2] + hr * 0.6], 6, 9);
  d = addCapsule(d, k, x, y, z, p.PSIS, p.PIIS, 7, 6);
  // Ušní plocha a silný pilíř od křížokyčelního kloubu k jamce (linea arcuata).
  d = addCapsule(d, k, x, y, z, p.SI1, p.SI2, 9, 8);
  const si = [(p.SI1[0] + p.SI2[0]) / 2, (p.SI1[1] + p.SI2[1]) / 2, (p.SI1[2] + p.SI2[2]) / 2];
  d = addCapsule(d, k, x, y, z, si, [A[0] - 6, A[1] + 8, A[2]], 10, 13);
  d = addCapsule(d, k, x, y, z, p.SI1, p.PE, 4, 5); // okraj vchodu pánve
  // Zadní okraj: velký sedací zářez → sedací trn → sedací hrbol.
  let back = capsule(x, y, z, p.SI2, p.GSN, 7, 7);
  back = Math.min(back, capsule(x, y, z, p.GSN, p.IS, 7, 4));
  back = Math.min(back, capsule(x, y, z, p.IS, p.IT, 6, 10));
  d = smin(d, back, k);
  // Tělo kosti sedací od jamky k hrbolu.
  d = addCapsule(d, k, x, y, z, [A[0] - 4, A[1] - hr * 0.6, A[2] - hr * 0.4], p.IT, 13, 11);
  d = smin(d, ellipsoid(x, y, z, p.IT, [11, 14, 13]), k);
  // Kost stydká: silné horní rameno, ploché tělo u spony, dolní rameno
  // k sedací kosti. Mezi nimi zůstane otvor (foramen obturatum).
  d = addCapsule(d, k, x, y, z, [A[0] - hr * 0.5, A[1] - 2, A[2] + hr * 0.5], p.PE, 13, 10);
  d = addCapsule(d, k, x, y, z, p.PE, [p.PS1[0] + 14, p.PS1[1] - 2, p.PS1[2] - 1], 10, 9);
  d = addPlate(d, k, x, y, z, [p.PS1[0] + 7, p.PS1[1], p.PS1[2]], [p.PS2[0] + 7, p.PS2[1], p.PS2[2]], [1, 0, 0], 11, 10, 6.5, 6);
  const ram = Math.min(capsule(x, y, z, [p.PS2[0] + 8, p.PS2[1] + 4, p.PS2[2]], p.RAM, 8, 7), capsule(x, y, z, p.RAM, p.IT, 7, 10));
  d = smin(d, ram, k);
  // Kyčelní jamka: masivní okolí, uvnitř vydlabaná polokoule otevřená
  // do strany, dolů a dopředu.
  const n = [0.67, -0.71, 0.22];
  const Ri = hr + 2.5; // mezera na kloubní chrupavku
  d = smin(d, ellipsoid(x, y, z, [A[0] - n[0] * 9, A[1] - n[1] * 9, A[2] - n[2] * 9], [Ri + 5, Ri + 7, Ri + 7]), k);
  const cup = Math.sqrt((x - A[0]) ** 2 + (y - A[1]) ** 2 + (z - A[2]) ** 2) - Ri;
  d = Math.max(d, -cup);
  return d;
}

/** Obálka (mm). */
export function pelvisBounds(p) {
  const pts = Object.values(p).filter(Array.isArray);
  const min = [0, 1, 2].map((i) => Math.min(...pts.map((q) => q[i])) - 22);
  const max = [0, 1, 2].map((i) => Math.max(...pts.map((q) => q[i])) + 22);
  const X = Math.max(Math.abs(min[0]), max[0]);
  return { min: [-X, min[1], min[2]], max: [X, max[1], max[2]] };
}
