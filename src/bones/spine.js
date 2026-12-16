import { sdfPart } from '../primitives.js';
import { vertebraParams, vertebraBounds, VERTEBRA_NAMES } from './vertebra.js';

/**
 * Páteř: 7 krčních, 12 hrudních a 5 bederních obratlů, mezi nimi
 * meziobratlové ploténky, dole kost křížová s kostrčí.
 *
 * Kotevní body (výšky v metrech) určuje kostra postavy:
 *   top = spodina lebky (horní okraj atlasu C1)
 *   c7  = střed ploténky C7/Th1, th12 = střed ploténky Th12/L1, l5 = střed ploténky L5/S1
 * Obratle a ploténky mají anatomické rozměry (zvětšené měřítkem postavy mm2m).
 * Skutečná páteř je prohnutá do tvaru S, naše je zatím rovná, a proto je
 * o něco kratší. Každý úsek se proto svisle mírně stlačí nebo natáhne (sy),
 * aby přesně vyplnil místo mezi kotvami.
 */
export function buildSpine({ top, c7, th12, l5 }, mm2m, z = 0) {
  const parts = [];
  const P = VERTEBRA_NAMES.map((_, i) => vertebraParams(i));
  const regions = [[0, 6, c7], [7, 18, th12], [19, 23, l5]];
  let y = top;
  for (const [first, last, bottom] of regions) {
    // Přirozená výška úseku: obratle + ploténky (poslední ploténka jen do půlky).
    let nominal = 0;
    for (let i = first; i <= last; i++) nominal += (2 * P[i].bh + (i === last ? 0.5 : 1) * P[i].disc) * mm2m;
    const sy = Math.max(0.3, (y - bottom) / nominal);
    for (let i = first; i <= last; i++) {
      const p = P[i];
      const h = 2 * p.bh * mm2m * sy;
      parts.push(sdfPart(`Obratel_${VERTEBRA_NAMES[i]}`, 'vert', [0, y - h / 2, z], mm2m, p, vertebraBounds(p), sy));
      y -= h;
      const dh = p.disc * mm2m * sy;
      if (i > 0) {
        // Ploténka pod obratlem (mezi atlasem C1 a čepovcem C2 ploténka není).
        const q = P[Math.min(23, i + 1)];
        const disc = { w: +(0.92 * (p.bw + q.bw) / 2).toFixed(2), d: +(0.92 * (p.bd + q.bd) / 2).toFixed(2), h: p.disc / 2 };
        const name = i === 23 ? 'Plotenka_L5_S1' : `Plotenka_${VERTEBRA_NAMES[i]}_${VERTEBRA_NAMES[i + 1]}`;
        parts.push(sdfPart(name, 'disc', [0, y - dh / 2, z], mm2m, disc,
          { min: [-disc.w - 2, -disc.h - 2, -disc.d - 2], max: [disc.w + 2, disc.h + 2, disc.d + 2] }, sy));
      }
      y -= dh;
    }
  }
  // Kost křížová a kostrč pod ploténkou L5/S1.
  const sac = { h: 100, w: 50, d: 15 };
  parts.push(sdfPart('Kost_krizova_a_kostrc', 'sacrum', [0, y, z], mm2m, sac,
    { min: [-sac.w - 4, -sac.h - 32, -sac.h * 0.4 - 22], max: [sac.w + 4, 4, sac.d + 4] }));
  return parts;
}

/**
 * Páteř v přirozené (nestlačené) délce: pro knihovnu modelů.
 * Vrátí díly a délku od horního okraje C1 po ploténku L5/S1 v metrech.
 */
export function buildSpineNatural(mm2m) {
  const P = VERTEBRA_NAMES.map((_, i) => vertebraParams(i));
  const region = (a, b) => {
    let h = 0;
    for (let i = a; i <= b; i++) h += (2 * P[i].bh + (i === b ? 0.5 : 1) * P[i].disc) * mm2m;
    return h;
  };
  const cerv = region(0, 6), thor = region(7, 18) + 0.5 * P[6].disc * mm2m, lumb = region(19, 23) + 0.5 * P[18].disc * mm2m;
  // Spodek kosti křížové s kostrčí je asi 13 cm pod ploténkou L5/S1.
  const top = cerv + thor + lumb + 0.132 * mm2m * 1000;
  const c7 = top - cerv, th12 = c7 - thor, l5 = th12 - lumb;
  return { parts: buildSpine({ top, c7, th12, l5 }, mm2m), length: top - l5 };
}

/** Přirozená délka páteře C1–L5 (po střed ploténky L5/S1) v mm. */
export function spineNaturalLengthMm() {
  const P = VERTEBRA_NAMES.map((_, i) => vertebraParams(i));
  return P.reduce((h, p, i) => h + 2 * p.bh + ([6, 18, 23].includes(i) ? 0.5 : 1) * p.disc, 0);
}
