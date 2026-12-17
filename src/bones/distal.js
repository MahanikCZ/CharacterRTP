import { smin, capsule, ellipsoid, plate } from './shapes.js';

/**
 * Kosti předloktí, zápěstí a zánártí (vzdálenostní pole v mm).
 *
 * Předloktí a zápěstí mají stejné osy jako pažní kost (viz shoulder.js):
 *   x = zevní strana paže (v T-pose nahoru, na hřbet ruky), y = podél kosti
 *   (kost míří do -y), z = dopředu (u dlaně dolů je to strana palce).
 *   Předloktí je v pronaci: vřetenní kost začíná nahoře u hlavičky pažní kosti
 *   a kříží se dopředu k palci, loketní kost zůstává vzadu na straně malíčku.
 *   Šablona: od středu lokte ke středu zápěstí 256 mm (muž 175,5 cm).
 * Zánártí: osy jako svět (x = zevní strana nohy, y nahoru, z dopředu),
 *   počátek ve středu hlezenního kloubu (84 mm nad podlahou), šablona pro chodidlo dlouhé 267 mm.
 * Strana těla: p.side = 1 (levá) nebo -1 (pravá), zrcadlí se osa x.
 */
export const FOREARM_L = 256;
export const FOOT_L = 267;
export const HAND_L = 190;

/** Loketní kost (ulna): okovec za kladkou pažní kosti, dřík k hlavičce u malíčku. */
export function ulnaDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  // Dřík: řetěz kuželů (bez zaoblení ve spojích, aby nevznikaly prstence).
  let d = Math.min(
    capsule(x, y, z, [-11, -16, -7], [-10, -70, -7], 9.5, 7.5),
    capsule(x, y, z, [-10, -70, -7], [-7, -160, -11], 7.5, 5.8),
    capsule(x, y, z, [-7, -160, -11], [-4, -236, -14], 5.8, 5.6),
  );
  // Okovec (olecranon) vzadu, zasahuje do jamky na pažní kosti; korunový výběžek vpředu.
  d = smin(d, capsule(x, y, z, [-11, -16, -11], [-10, 16, -15], 10, 8), 6);
  d = smin(d, ellipsoid(x, y, z, [-10, -14, 8], [7, 6, 6]), 4);
  // Hlavička a bodcovitý výběžek u zápěstí.
  d = smin(d, ellipsoid(x, y, z, [-3, -245, -14], [8, 7, 8]), 4);
  d = smin(d, capsule(x, y, z, [-2, -246, -19], [-1, -255, -21], 3.2, 2.2), 2);
  // Hrbol pro vřetenní kost (radiální zářez) a zářez pro kladku pažní kosti.
  d = Math.max(d, -capsule(x, y, z, [-27, 2, 0], [3, 2, 0], 12.5));
  d = Math.max(d, -(Math.sqrt((x - 13) ** 2 + (y + 15) ** 2 + (z - 4) ** 2) - 12));
  return d;
}

/** Vřetenní kost (radius): hlavička pod hlavičkou pažní kosti, rozšířený konec u palce. */
export function radiusDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  // Hlavička (disk) s jamkou pro hlavičku pažní kosti, krček a drsnatina.
  let d = capsule(x, y, z, [13, -13, 4], [13, -17, 4], 11.5, 11.5);
  let sh = Math.min(
    capsule(x, y, z, [13, -18, 4], [11, -34, 3], 7, 6.5),
    capsule(x, y, z, [11, -34, 3], [7, -70, 4], 6.5, 7),
    capsule(x, y, z, [7, -70, 4], [1, -140, 9], 7, 6.3),
    capsule(x, y, z, [1, -140, 9], [-3, -205, 14], 6.3, 7.8),
  );
  d = smin(d, sh, 4);
  d = smin(d, ellipsoid(x, y, z, [7, -44, -2], [6, 9, 6]), 4);
  // Rozšířený dolní konec (široký ve směru palec – malíček) a bodcovitý výběžek.
  d = smin(d, plate(x, y, z, [-3, -200, 13], [-4, -249, 13], [0, 0, 1], 8, 16, 6.5, 10), 6);
  d = smin(d, capsule(x, y, z, [-4, -244, 24], [-4, -255, 27], 4.5, 3.2), 3);
  // Jamka pro hlavičku pažní kosti a zářez pro hlavičku loketní kosti.
  d = Math.max(d, -(Math.sqrt((x - 13) ** 2 + (y - 2) ** 2 + (z - 5) ** 2) - 11.5));
  d = Math.max(d, -ellipsoid(x, y, z, [-3, -245, -14], [9.5, 8.5, 9.5]));
  return d;
}

/**
 * Zápěstní kosti jako jeden blok (8 kůstek zjednodušeno): klenutý hřbet,
 * na dlaňové straně žlábek karpálního tunelu, hrbolky hrášku a mnohohranné kosti.
 * Počátek ve středu zápěstí, šablona pro ruku dlouhou 190 mm.
 */
export function carpusDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  let d = ellipsoid(x, y, z, [0, -11, 2], [9.5, 8, 23]);
  d = smin(d, ellipsoid(x, y, z, [0, -25, 1], [9, 8.5, 24]), 6);
  d = smin(d, ellipsoid(x, y, z, [-8, -12, -18], [5, 5, 5]), 3); // hrášková kost
  d = smin(d, ellipsoid(x, y, z, [-7, -27, -17], [5, 4, 4]), 3); // háček hákovité kosti
  d = smin(d, ellipsoid(x, y, z, [-6, -27, 20], [6, 6, 7]), 3); // mnohohranná kost (pro palec)
  d = Math.max(d, -capsule(x, y, z, [-15, 0, 1], [-15, -36, 1], 8)); // karpální tunel
  return d;
}

/**
 * Zánártní kosti jako jeden blok: kost hlezenní (s kladkou pod holenní kostí),
 * patní kost, kost loďkovitá, krychlová a tři klínové.
 */
export function tarsusDistance(p, x0, y, z) {
  const x = x0 * (p.side || 1);
  // Patní kost: od hrbolu paty dopředu ke kosti krychlové (spodek 16 mm nad podlahou = pata).
  let d = capsule(x, y, z, [2, -50, -48], [7, -50, 20], 18, 13);
  d = smin(d, ellipsoid(x, y, z, [3, -54, -50], [15, 17, 15]), 6);
  d = smin(d, ellipsoid(x, y, z, [-12, -38, -8], [8, 6, 12]), 4); // podpěra hlezenní kosti
  // Hlezenní kost: tělo s kladkou, krček a hlavice (míří dopředu a dovnitř).
  d = smin(d, ellipsoid(x, y, z, [0, -16, -2], [15, 15, 18]), 5);
  d = smin(d, capsule(x, y, z, [-1, -20, 8], [-5, -29, 32], 12, 12), 5);
  d = smin(d, Math.sqrt((x + 7) ** 2 + (y + 32) ** 2 + (z - 37) ** 2) - 13, 4);
  // Loďkovitá, krychlová a klínové kosti (podélná klenba).
  d = smin(d, ellipsoid(x, y, z, [-10, -37, 48], [14, 11, 8]), 4);
  d = smin(d, ellipsoid(x, y, z, [14, -54, 49], [11, 10, 13]), 4);
  d = smin(d, ellipsoid(x, y, z, [-15, -42, 63], [9, 13, 9]), 4);
  d = smin(d, ellipsoid(x, y, z, [-3, -37, 61], [7, 10, 8]), 4);
  d = smin(d, ellipsoid(x, y, z, [8, -42, 59], [8, 10, 9]), 4);
  // Kladka: mělký žlábek pod holenní kostí (osa zleva doprava).
  d = Math.max(d, -capsule(x, y, z, [-20, 14, -2], [20, 14, -2], 16.5));
  return d;
}

const mirror = (s, lo, hi, rest) => ({ min: [s > 0 ? lo : -hi, ...rest.min], max: [s > 0 ? hi : -lo, ...rest.max] });
export const ulnaBounds = (p) => mirror(p.side || 1, -24, 4, { min: [-262, -30], max: [30, 18] });
export const radiusBounds = (p) => mirror(p.side || 1, -18, 28, { min: [-262, -14], max: [0, 36] });
export const carpusBounds = (p) => mirror(p.side || 1, -16, 12, { min: [-40, -28], max: [0, 30] });
export const tarsusBounds = (p) => mirror(p.side || 1, -30, 32, { min: [-74, -70], max: [6, 76] });
