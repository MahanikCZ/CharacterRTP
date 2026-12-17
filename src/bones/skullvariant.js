// Varianty lebky: z pohlaví, věku a populace spočítá cílové polohy
// kraniometrických bodů. Lebka se pak deformuje thin-plate spline (tps.js)
// tak, aby body ležely na cílových místech.
//
// Postup:
//  1. Kraniometrické míry (Howellsovy zkratky GOL, XCB, ZYB…) mají pro každou
//     variantu cílový poměr k výchozí lebce (průměrný dospělý muž, evropský typ).
//  2. Každá míra má svůj „mód“: posun skupiny bodů podél jedné osy
//     (např. ZYB = šířka mezi jařmovými oblouky = body zygion ve směru X).
//  3. Síly módů se dopočítají tak, aby všechny míry trefily cíl (pár kroků Newtona).
//  4. Navíc se přičtou tvarové znaky v mm (nadočnicové oblouky, bradavkový
//     výběžek, brada), které nejsou délkou, ale tvarem.
//
// Poměry jsou zaokrouhlené odhady podle průměrů skupin v Howellsově databázi
// a literatury o růstu lebky; jsou vědomě jednoduché a půjdou upřesnit.

/** Míry: [zkratka, popis, body A, body B (pro šířky dvojice L/R)]. */
export const MEASURES = {
  GOL: { label: 'Délka lebky (glabella – opisthocranion)', a: 'glabella', b: 'opisthocranion' },
  XCB: { label: 'Šířka lebky (euryon)', a: 'euryon_L', b: 'euryon_R' },
  BBH: { label: 'Výška basion – bregma', a: 'basion', b: 'bregma' },
  WFB: { label: 'Nejmenší šířka čela', a: 'frontotemporale_L', b: 'frontotemporale_R' },
  ZYB: { label: 'Šířka obličeje (zygion)', a: 'zygion_L', b: 'zygion_R' },
  NPH: { label: 'Výška horního obličeje (nasion – prosthion)', a: 'nasion', b: 'prosthion' },
  NLH: { label: 'Výška nosu (nasion – nasospinale)', a: 'nasion', b: 'nasospinale' },
  NLB: { label: 'Šířka nosního otvoru', a: 'alare_L', b: 'alare_R' },
  OBB: { label: 'Šířka očnice', a: 'dacryon_L', b: 'ectoconchion_L' },
  OBH: { label: 'Výška očnice', a: 'supraorbitale_L', b: 'orbitale_L' },
  BNL: { label: 'Délka spodiny (basion – nasion)', a: 'basion', b: 'nasion' },
  BPL: { label: 'Basion – prosthion (vysunutí čelistí)', a: 'basion', b: 'prosthion' },
  GOG: { label: 'Šířka dolní čelisti (gonion)', a: 'gonion_L', b: 'gonion_R' },
  SYM: { label: 'Výška brady (infradentale – gnathion)', a: 'infradentale', b: 'gnathion' },
  RAM: { label: 'Výška ramene čelisti (condylion – gonion)', a: 'condylion_L', b: 'gonion_L' },
};

// Módy: pro každou míru osa, střed (souřadnice na ose, u 'absX' vzdálenost od
// středové roviny) a váhy bodů (platí pro _L i _R). Body bez váhy se nehýbou.
// Mód se středem bodově zvětšuje vzdálenost od středu; mód 'shift' posouvá body
// o 10 mm na jednotku síly (pro míry, kde by střed ležel skoro v bodě).
const MODES = {
  GOL: { axis: 2, pivot: 0, w: { opisthocranion: 1, lambda: 1, euryon: 0.6, mastoidale: 0.3, opisthion: 0.3 } },
  XCB: { axis: 0, pivot: 0, w: { euryon: 1, frontotemporale: 0.5, mastoidale: 0.5, porion: 0.4 } },
  BBH: { axis: 1, pivot: 0, w: { vertex: 1, bregma: 1, lambda: 0.8, euryon: 0.6, frontotemporale: 0.4 } },
  WFB: { axis: 0, pivot: 0, w: { frontotemporale: 1 } },
  ZYB: { axis: 0, pivot: 0, w: { zygion: 1, ectoconchion: 0.4, orbitale: 0.3, coronion: 0.6, condylion: 0.3 } },
  NPH: {
    axis: 1, pivot: 30.67, w: {
      prosthion: 1, nasospinale: 1, alare: 1, rhinion: 1, orbitale: 1, zygion: 0.6,
      infradentale: 1, pogonion: 1, gnathion: 1, menton: 1, gonion: 0.6, coronion: 0.4,
    },
  },
  NLH: { axis: 1, pivot: 30.67, w: { nasospinale: 1, alare: 0.8, rhinion: 0.6 } },
  NLB: { axis: 0, pivot: 0, w: { alare: 1 } },
  OBB: { axis: 'absX', pivot: 12.6, w: { ectoconchion: 1, orbitale: 0.5, supraorbitale: 0.4 } },
  OBH: { axis: 1, pivot: 18.5, w: { supraorbitale: 1, orbitale: 1 } },
  BNL: {
    axis: 2, pivot: 3.39, w: {
      nasion: 1, glabella: 1, rhinion: 1, dacryon: 1, supraorbitale: 1, orbitale: 1, alare: 1, nasospinale: 1,
      prosthion: 1, ectoconchion: 0.8, frontotemporale: 0.5, infradentale: 1, pogonion: 1, gnathion: 1, menton: 1,
      zygion: 0.4, coronion: 0.5,
    },
  },
  BPL: { axis: 2, shift: true, w: { prosthion: 1, nasospinale: 0.5, alare: 0.3, infradentale: 1, pogonion: 0.7, gnathion: 0.7, menton: 0.5 } },
  GOG: { axis: 0, pivot: 0, w: { gonion: 1 } },
  SYM: { axis: 1, pivot: -56.65, w: { gnathion: 1, menton: 1, pogonion: 0.9 } },
  RAM: { axis: 1, pivot: -12.3, w: { gonion: 1, menton: 0.4, gnathion: 0.3 } },
};

// Poměr ženské míry k mužské (stejná populace).
const FEMALE = {
  GOL: 0.955, XCB: 0.97, BBH: 0.96, WFB: 0.97, ZYB: 0.93, NPH: 0.94, NLH: 0.94, NLB: 0.96,
  OBB: 0.96, OBH: 0.99, BNL: 0.95, BPL: 0.95, GOG: 0.91, SYM: 0.88, RAM: 0.88,
};
// Tvarové znaky dospělé ženy proti muži v mm (posuny bodů [x, y, z]; x se zrcadlí na pravou stranu).
const FEMALE_SHAPE = {
  glabella: [0, 0, -3.5], supraorbitale: [0, 0, -2], nasion: [0, 0, -1],
  mastoidale: [0, 4, 0], pogonion: [0, 0, -1.5], gnathion: [0, 1, -1], gonion: [-2.5, 2, 0],
};

// Populace: poměry proti evropskému typu (výchozí lebka).
export const POPULATIONS = {
  eu: { label: 'Evropský typ', r: {}, shape: {} },
  ea: {
    label: 'Východoasijský typ',
    r: { GOL: 0.975, XCB: 1.03, ZYB: 1.04, NPH: 1.04, NLH: 1.02, NLB: 1.05, OBH: 1.06, WFB: 0.98, BPL: 1.02, GOG: 1.04 },
    // Plošší kořen a hřbet nosu, méně výrazné obočí.
    shape: { rhinion: [0, 0, -3], nasion: [0, 0, -1.5], glabella: [0, 0, -1.5] },
  },
  af: {
    label: 'Africký typ (subsaharský)',
    r: { XCB: 0.95, BBH: 0.98, ZYB: 0.98, NPH: 0.94, NLH: 0.94, NLB: 1.12, OBH: 0.97, WFB: 0.97, BPL: 1.07 },
    // Plošší nosní kůstky, vysunutý zubní oblouk (alveolární prognatie).
    shape: { rhinion: [0, 0, -3], prosthion: [0, 0, 1.5], infradentale: [0, 0, 1.5] },
  },
};

// Růst: podíl dospělé míry v 6 letech a věk, kdy míra dosáhne dospělé hodnoty.
// Mozkovna roste brzy (v 6 letech ~ 90 %), obličej a čelist dlouho do puberty.
const GROWTH = {
  GOL: [0.91, 15], XCB: [0.93, 14], BBH: [0.90, 15], WFB: [0.92, 15], ZYB: [0.80, 18], NPH: [0.72, 18],
  NLH: [0.70, 18], NLB: [0.85, 16], OBB: [0.88, 15], OBH: [0.90, 15], BNL: [0.85, 17], BPL: [0.82, 18],
  GOG: [0.78, 18], SYM: [0.70, 18], RAM: [0.68, 19],
};
// Dětská lebka nemá nadočnicové oblouky ani výraznou bradu a bradavkový výběžek.
const CHILD_SHAPE = {
  glabella: [0, 0, -4], supraorbitale: [0, 0, -2.5], mastoidale: [0, 6, 0], pogonion: [0, 0, -2],
};

// Individuální tvarové posuny v mm na jednotku posuvníku (kladné = dopředu).
// Rozptyl mezi jednotlivci je u těchto znaků větší než mezi pohlavími a populacemi.
//  brow: nadočnicové oblouky a glabella (vystouplost obočí),
//  chin: brada (pogonion) dopředu / dozadu,
//  jaw:  celá dolní čelist dopředu (podkus, skus III. třídy) nebo dozadu
//        (ustupující čelist s předkusem, II. třída); kloubní výběžky zůstávají v kloubu.
const INDIV_SHAPE = {
  brow: { glabella: [0, 0, 1], supraorbitale: [0, 0, 0.7], nasion: [0, 0, 0.25] },
  chin: { pogonion: [0, 0, 1], gnathion: [0, 0, 0.8], menton: [0, 0, 0.5] },
  jaw: {
    infradentale: [0, 0, 1], pogonion: [0, 0, 1], gnathion: [0, 0, 1], menton: [0, 0, 1],
    gonion: [0, 0, 0.45], coronion: [0, 0, 0.6],
  },
};

export const AGE_MIN = 6, AGE_ADULT = 20;

const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** 0 = dítě 6 let, 1 = dospělý (pro danou míru). */
const grown = (age, done) => smooth((age - AGE_MIN) / (done - AGE_MIN));
const baseName = (k) => k.replace(/_[LR]$/, '');
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
export const measure = (L, key) => dist(L[MEASURES[key].a], L[MEASURES[key].b]);

/**
 * Výchozí parametry varianty.
 * sex: 0 = žena, 1 = muž (mezi tím plynule), age v letech, pop: klíč z POPULATIONS,
 * indiv: individuální násobky měr, např. { ZYB: 1.03 },
 * shape: individuální tvarové posuny v mm { brow, chin, jaw } (viz INDIV_SHAPE).
 */
export const DEFAULT_VARIANT = { sex: 1, age: 25, pop: 'eu', indiv: {}, shape: {} };

/** Cílové poměry měr k výchozí lebce a tvarové posuny v mm. */
export function variantTargets(v) {
  const pop = POPULATIONS[v.pop] ?? POPULATIONS.eu;
  const adult = grown(v.age, 18); // jak moc už se projevují pohlavní znaky
  const fem = (1 - v.sex) * adult;
  const ratio = {};
  for (const k of Object.keys(MEASURES)) {
    const [f6, done] = GROWTH[k];
    const g = f6 + (1 - f6) * grown(v.age, done);
    ratio[k] = (1 + fem * (FEMALE[k] - 1)) * (pop.r[k] ?? 1) * g * (v.indiv?.[k] ?? 1);
  }
  const shape = {};
  const add = (tbl, f) => {
    for (const [k, d] of Object.entries(tbl)) {
      const s = shape[k] ?? [0, 0, 0];
      shape[k] = [s[0] + d[0] * f, s[1] + d[1] * f, s[2] + d[2] * f];
    }
  };
  add(FEMALE_SHAPE, fem);
  add(pop.shape, 1);
  add(CHILD_SHAPE, 1 - adult);
  for (const [k, mm] of Object.entries(v.shape ?? {})) if (INDIV_SHAPE[k] && mm) add(INDIV_SHAPE[k], mm);
  return { ratio, shape };
}

/** Posun bodů od jednoho módu se silou s (s = 0: beze změny). */
function applyMode(L0, out, mode, s) {
  for (const [k, p] of Object.entries(L0)) {
    const w = mode.w[k] ?? mode.w[baseName(k)];
    if (!w) continue;
    if (mode.shift) {
      out[k][mode.axis] += 10 * s * w;
    } else if (mode.axis === 'absX') {
      const sg = Math.sign(p[0]) || 1;
      out[k][0] += sg * s * w * (Math.abs(p[0]) - mode.pivot);
    } else {
      out[k][mode.axis] += s * w * (p[mode.axis] - mode.pivot);
    }
  }
}

/**
 * Cílové polohy bodů pro variantu.
 * @param L0 výchozí body { název: [x, y, z] } v mm
 * @returns { L, ratio, achieved } – L: nové body, ratio: cílové poměry, achieved: dosažené poměry
 */
export function variantLandmarks(L0, variant) {
  const { ratio, shape } = variantTargets(variant);
  const keys = Object.keys(MEASURES);
  const base = Object.fromEntries(keys.map((k) => [k, measure(L0, k)]));
  // Tvarové posuny (x se zrcadlí na pravou stranu).
  const shaped = {};
  for (const [k, p] of Object.entries(L0)) {
    const d = shape[k] ?? shape[baseName(k)];
    const sx = k.endsWith('_R') ? -1 : 1;
    shaped[k] = d ? [p[0] + sx * d[0], p[1] + d[1], p[2] + d[2]] : [...p];
  }
  const build = (s) => {
    const out = Object.fromEntries(Object.entries(shaped).map(([k, p]) => [k, [...p]]));
    keys.forEach((k, i) => applyMode(shaped, out, MODES[k], s[i]));
    return out;
  };
  // Newtonova metoda: míry závisí na silách módů téměř lineárně, stačí pár kroků.
  const n = keys.length;
  let s = new Array(n).fill(0);
  const resid = (Lx) => keys.map((k) => measure(Lx, k) - ratio[k] * base[k]);
  for (let it = 0; it < 8; it++) {
    const r0 = resid(build(s));
    if (Math.max(...r0.map(Math.abs)) < 0.01) break;
    const J = Array.from({ length: n }, () => new Array(n).fill(0));
    const h = 1e-3;
    for (let j = 0; j < n; j++) {
      const sj = [...s];
      sj[j] += h;
      const rj = resid(build(sj));
      for (let i = 0; i < n; i++) J[i][j] = (rj[i] - r0[i]) / h;
    }
    const ds = solve(J, r0.map((x) => -x));
    s = s.map((x, i) => x + ds[i]);
  }
  const L = build(s);
  const achieved = Object.fromEntries(keys.map((k) => [k, measure(L, k) / base[k]]));
  return { L, ratio, achieved, base };
}

/** Řešení malé soustavy A·x = b (Gauss s výběrem hlavního prvku). */
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[n] / row[i]));
}
