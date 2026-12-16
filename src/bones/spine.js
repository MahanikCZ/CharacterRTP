import { sdfPart } from '../primitives.js';
import { vertebraParams, vertebraBounds, VERTEBRA_NAMES } from './vertebra.js';

/**
 * Páteř: 7 krčních, 12 hrudních a 5 bederních obratlů, mezi nimi
 * meziobratlové ploténky, dole kost křížová s kostrčí. Páteř je prohnutá
 * do tvaru S jako u zdravého dospělého ve stoje:
 *
 *   kost křížová  sklon horní plochy S1 asi 40° (sacral slope)
 *   bederní lordóza  L1–S1 asi 50°, dvě třetiny připadají na L4–S1
 *   hrudní kyfóza  Th1–Th12 asi 35°, vrchol kolem Th7
 *   krční lordóza  C2–C7 asi 18°, sklon horní plochy Th1 asi 25°
 *
 * Hodnoty jsou průměry ze studií sagitálního profilu zdravých dospělých
 * (např. Iyer a kol. 2016, PMC5916630: bederní lordóza 49 ± 12°,
 * hrudní kyfóza Th5–Th12 35 ± 10°, pánevní incidence 49 ± 12°).
 * Celá křivka je vyvážená: střed horní plochy C1 leží svisle nad středem
 * horní plochy S1, jako u člověka, který stojí rovně.
 */

// Úhel (°) v ploténce nad daným obratlem, zdola nahoru. Kladný = předklon
// (kyfóza), záporný = záklon (lordóza). Index = obratel pod ploténkou.
const SACRAL_SLOPE = 40;
const DISC_ANGLE = {
  S1: -16, // L5/S1
  23: -13, 22: -10, 21: -7, 20: -4, // L4/L5 … L1/L2  (bederní lordóza celkem 50°)
  19: 0, // Th12/L1 přechod
  18: 1, 17: 2, 16: 3, 15: 4, 14: 4.5, 13: 4.5, 12: 4.5, 11: 4, 10: 3.5, 9: 2.5, 8: 1.5, // hrudní kyfóza 35°
  7: -5, // Th1/C7
  6: -3, 5: -4, 4: -4, 3: -4, 2: -3, // krční lordóza C2–C7
  1: -2, // C1/C2 (bez ploténky)
};

/**
 * Sestaví křivku páteře v mm (zdola od středu horní plochy S1).
 * Vrací prvky {type, i, y, z, rot} (střed a náklon) a polohu horní plochy C1.
 */
function spineCurve() {
  const P = VERTEBRA_NAMES.map((_, i) => vertebraParams(i));
  const items = [];
  let y = 0, z = 0, th = SACRAL_SLOPE;
  const step = (len) => { const r = (th * Math.PI) / 180; y += len * Math.cos(r); z += len * Math.sin(r); };
  for (let i = 23; i >= 0; i--) {
    const p = P[i];
    // Ploténka pod obratlem i (mezi C1 a C2 žádná není).
    const ang = DISC_ANGLE[i === 23 ? 'S1' : i + 1] ?? 0;
    if (i > 0) {
      const q = P[Math.min(23, i + 1)];
      step(p.disc / 2);
      th += ang / 2;
      items.push({ type: 'disc', i, y, z, rot: th, p: {
        w: +(0.92 * (p.bw + q.bw) / 2).toFixed(2), d: +(0.92 * (p.bd + q.bd) / 2).toFixed(2), h: p.disc / 2 } });
      th += ang / 2;
      step(p.disc / 2);
    } else {
      th += ang; // C1 sedí přímo na C2
    }
    step(p.bh);
    items.push({ type: 'vert', i, y, z, rot: th, p });
    step(p.bh);
  }
  return { items, top: { y, z } };
}

/**
 * Páteř do kostry: horní okraj C1 ve výšce top, střed horní plochy S1 ve
 * výšce l5 (metry). Velikost obratlů je dána měřítkem mm2m; křivka se
 * celá nepatrně zvětší nebo zmenší (f), aby přesně vyplnila místo.
 * z = předozadní poloha středu S1 a C1. Vrací díly a polohu Th7 (pro hrudník).
 */
export function buildSpine({ top, l5 }, mm2m, z0 = 0) {
  const { items, top: t } = spineCurve();
  // Natočení celé křivky, aby C1 stál svisle nad S1 (vyvážený stoj).
  const lean = Math.atan2(t.z, t.y);
  const cl = Math.cos(lean), sl = Math.sin(lean);
  const height = Math.hypot(t.y, t.z);
  const f = Math.max(0.5, Math.min(1.5, (top - l5) / (height * mm2m)));
  const s = mm2m * f;
  const parts = [];
  let th7 = { y: l5, z: z0 };
  const place = (it) => {
    const y = it.y * cl + it.z * sl, z = -it.y * sl + it.z * cl;
    return [0, l5 + y * s, z0 + z * s];
  };
  for (const it of items) {
    const c = place(it);
    const rot = ((it.rot * Math.PI) / 180) - lean;
    if (it.type === 'vert') {
      if (it.i === 13) th7 = { y: c[1], z: c[2] };
      parts.push(sdfPart(`Obratel_${VERTEBRA_NAMES[it.i]}`, 'vert', c, s, it.p, vertebraBounds(it.p), rot));
    } else {
      const name = it.i === 23 ? 'Plotenka_L5_S1' : `Plotenka_${VERTEBRA_NAMES[it.i]}_${VERTEBRA_NAMES[it.i + 1]}`;
      const d = it.p;
      parts.push(sdfPart(name, 'disc', c, s, d,
        { min: [-d.w - 2, -d.h - 2, -d.d - 2], max: [d.w + 2, d.h + 2, d.d + 2] }, rot));
    }
  }
  // Kost křížová a kostrč pod ploténkou L5/S1, skloněná o sacral slope.
  const sac = { h: 100, w: 50, d: 18 };
  parts.push(sdfPart('Kost_krizova_a_kostrc', 'sacrum', [0, l5, z0], s, sac,
    { min: [-sac.w - 4, -sac.h - 28, -sac.d - 6], max: [sac.w + 4, 4, sac.h * 0.5 + sac.d + 6] },
    ((SACRAL_SLOPE * Math.PI) / 180) - lean));
  parts.th7 = th7;
  return parts;
}

/** Svislá výška páteře od S1 po horní okraj C1 v mm (s prohnutím). */
export function spineNaturalLengthMm() {
  const { top } = spineCurve();
  return Math.hypot(top.y, top.z);
}

/** Páteř v přirozené velikosti pro knihovnu: S1 ve výšce 13 cm × měřítko. */
export function buildSpineNatural(mm2m) {
  const l5 = 0.125 * mm2m * 1000;
  const parts = buildSpine({ top: l5 + spineNaturalLengthMm() * mm2m, l5 }, mm2m);
  return { parts };
}
