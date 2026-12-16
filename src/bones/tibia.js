/**
 * Holenní kost (tibia) jako sada průřezů podél osy kosti.
 *
 * t = 0 je horní plocha (tibiální plató u kolene), t = 1 je kloubní plocha
 * u kotníku; t > 1 je vnitřní kotník (malleolus medialis), který vybíhá dolů.
 * Rozměry jsou poměry k délce bérce L (střed kolene – střed kotníku):
 *   w  = polovina šířky (do strany), d = polovina hloubky (dopředu-dozadu)
 *   cx = posun středu průřezu dovnitř (k druhé noze), cz = posun dopředu
 *   tri = trojúhelníkovost průřezu (ostrá přední hrana holeně)
 *   notch = zářez vzadu mezi kondyly, tub = drsnatina vpředu pod kolenem
 *
 * Zdroje: plató muži 77,8 × 48,8 mm, ženy 66,5 × 43,1 mm (šířka × hloubka,
 * PMC6686072), tj. asi 0,184 × 0,115 L. Dřík uprostřed asi 31 × 23 mm
 * (hloubka × šířka, běžná osteometrie Martin T4/T5), dolní konec asi 45 mm.
 * Tvar mezi body (drsnatina, zúžení dříku, kotník) je odhad podle atlasů.
 */
export const TIBIA = [
  { t: 0.00, w: 0.092, d: 0.058, cx: 0.000, cz: -0.004, tri: 0.00, notch: 0.16, tub: 0.00 },
  { t: 0.03, w: 0.094, d: 0.060, cx: 0.000, cz: -0.004, tri: 0.00, notch: 0.14, tub: 0.02 },
  { t: 0.08, w: 0.080, d: 0.056, cx: 0.002, cz: 0.000, tri: 0.02, notch: 0.07, tub: 0.12 },
  { t: 0.14, w: 0.060, d: 0.050, cx: 0.003, cz: 0.004, tri: 0.06, notch: 0.02, tub: 0.14 },
  { t: 0.22, w: 0.042, d: 0.044, cx: 0.003, cz: 0.004, tri: 0.10, notch: 0.00, tub: 0.04 },
  { t: 0.35, w: 0.031, d: 0.040, cx: 0.002, cz: 0.003, tri: 0.13, notch: 0.00, tub: 0.00 },
  { t: 0.55, w: 0.027, d: 0.037, cx: 0.002, cz: 0.002, tri: 0.12, notch: 0.00, tub: 0.00 },
  { t: 0.70, w: 0.027, d: 0.033, cx: 0.002, cz: 0.001, tri: 0.08, notch: 0.00, tub: 0.00 },
  { t: 0.82, w: 0.033, d: 0.033, cx: 0.002, cz: 0.000, tri: 0.03, notch: 0.00, tub: 0.00 },
  { t: 0.92, w: 0.047, d: 0.039, cx: 0.003, cz: 0.000, tri: 0.00, notch: 0.00, tub: 0.00 },
  { t: 0.98, w: 0.055, d: 0.044, cx: 0.004, cz: 0.000, tri: 0.00, notch: 0.00, tub: 0.00 },
  { t: 1.00, w: 0.054, d: 0.043, cx: 0.004, cz: 0.000, tri: 0.00, notch: 0.00, tub: 0.00 },
  // Vnitřní kotník: malý výběžek na vnitřní straně, sahá pod kloubní plochu.
  { t: 1.03, w: 0.020, d: 0.022, cx: 0.036, cz: 0.002, tri: 0.00, notch: 0.00, tub: 0.00 },
  { t: 1.055, w: 0.010, d: 0.013, cx: 0.038, cz: 0.002, tri: 0.00, notch: 0.00, tub: 0.00 },
];
