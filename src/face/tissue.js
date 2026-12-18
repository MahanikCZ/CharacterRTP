// Tloušťky měkkých tkání obličeje (kůže + tuk + sval nad kostí) pro forenzní
// rekonstrukci obličeje z lebky. Bez importů, aby šlo použít ve Workeru.
//
// Hodnoty v mm jsou průměry dospělých s normální postavou podle
//   – Stephan & Simpson 2008, J Forensic Sci 53(6):1257 (T-tabulky, souhrn
//     tisíců měření z mnoha studií),
//   – De Greef a kol. 2006, Forensic Sci Int 159S:S126 (967 Belgičanů,
//     ultrazvuk, rozlišuje pohlaví, věk a BMI),
//   – Wilkinson 2002 a Stephan 2013 pro děti (zhruba 6–10 let).
// Sklon k BMI (mm na 1 jednotku BMI) a k věku (mm za 10 let nad 30 let)
// jsou zaokrouhlené odhady z regresí De Greef 2006: tváře a čelist se
// s postavou mění hodně, čelo a nos skoro vůbec; rty s věkem tenčí,
// brada a podbradek zesilují.
//
// Poloha bodu: guess(L, s) = odhad polohy na kosti z kraniometrických bodů,
// dir(s) = směr ven (kolík se zapíchne kolmo na kost, zprůměrováno s tímto
// směrem). s = +1 levá strana (+X), −1 pravá. sym = false → bod je na středu.

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const side = (L, k, s) => L[`${k}_${s > 0 ? 'L' : 'R'}`];

// [id, popis, guess, dir, muž, žena, BMI sklon, věk sklon, dítě, sym]
const T = [
  ['glabella', 'Glabella (mezi obočím)', (L) => L.glabella, () => [0, 0.2, 1], 5.5, 5.4, 0.10, 0.10, 4.6, false],
  ['nasion', 'Kořen nosu (nasion)', (L) => L.nasion, () => [0, 0, 1], 6.8, 6.3, 0.10, 0.00, 6.0, false],
  ['rhinion', 'Konec nosních kůstek (rhinion)', (L) => L.rhinion, () => [0, 0.3, 1], 2.8, 2.6, 0.03, 0.00, 2.2, false],
  ['midphiltrum', 'Střed philtra (nad rtem)', (L) => mix(L.nasospinale, L.prosthion, 0.5), () => [0, 0, 1], 12.0, 10.6, 0.15, -0.35, 10.5, false],
  ['labsup', 'Horní ret', (L) => L.prosthion, () => [0, -0.1, 1], 12.8, 11.1, 0.15, -0.40, 11.0, false],
  ['labinf', 'Dolní ret', (L) => add(L.infradentale, [0.5, -3, 0]), () => [0, 0, 1], 13.8, 12.6, 0.15, -0.20, 11.5, false],
  ['supramentale', 'Rýha pod rtem', (L) => mix(L.infradentale, L.pogonion, 0.5), () => [0, 0, 1], 11.0, 10.5, 0.20, 0.10, 10.0, false],
  ['pogonion', 'Brada (pogonion)', (L) => L.pogonion, () => [0, 0, 1], 11.4, 11.4, 0.30, 0.15, 10.0, false],
  ['menton', 'Pod bradou (menton)', (L) => L.menton, () => [0, -1, 0.3], 7.5, 7.0, 0.40, 0.25, 6.5, false],
  ['frontal', 'Střed čela', (L) => mix(L.glabella, L.bregma, 0.35), () => [0, 0.4, 1], 4.6, 4.4, 0.10, 0.00, 4.0, false],
  ['vertex', 'Temeno', (L) => L.vertex, () => [0, 1, 0], 5.5, 5.5, 0.05, 0.00, 4.5, false],
  ['lambda', 'Lambda (zadní temeno)', (L) => L.lambda, () => [0, 0.5, -1], 6.0, 5.8, 0.05, 0.00, 5.0, false],
  ['opisthocranion', 'Týl', (L) => L.opisthocranion, () => [0, 0, -1], 6.5, 6.0, 0.10, 0.00, 5.0, false],
  ['inion', 'Pod týlem (úpony šíjových svalů)', (L) => mix(L.opisthocranion, L.opisthion, 0.45), () => [0, -0.3, -1], 9.0, 8.0, 0.25, 0.10, 7.0, false],
  ['eminence', 'Čelní hrbol', (L, s) => add(mix(L.glabella, L.bregma, 0.4), [s * 28, 0, 0]), (s) => [s * 0.3, 0.4, 1], 4.4, 4.2, 0.08, 0.00, 4.0, true],
  ['parietal', 'Temenní hrbol', (L, s) => add(mix(L.bregma, L.lambda, 0.5), [s * 45, -10, 0]), (s) => [s, 0.6, 0], 5.8, 5.6, 0.05, 0.00, 4.8, true],
  ['euryon', 'Nejširší místo lebky', (L, s) => side(L, 'euryon', s), (s) => [s, 0, 0], 6.0, 5.8, 0.08, 0.00, 5.0, true],
  ['supraorbital', 'Nad okem', (L, s) => side(L, 'supraorbitale', s), () => [0, 0.3, 1], 6.3, 6.0, 0.12, 0.00, 5.5, true],
  ['infraorbital', 'Pod okem', (L, s) => add(side(L, 'orbitale', s), [0, -4, 0]), (s) => [s * 0.1, 0, 1], 6.3, 7.0, 0.25, 0.15, 6.5, true],
  ['latorbit', 'Vnější okraj očnice', (L, s) => add(side(L, 'ectoconchion', s), [s * 4, -2, 0]), (s) => [s, 0, 0.7], 8.0, 8.4, 0.25, 0.10, 7.0, true],
  ['malar', 'Lícní kost', (L, s) => add(side(L, 'orbitale', s), [s * 12, -16, 0]), (s) => [s * 0.5, 0, 1], 10.5, 11.5, 0.45, 0.20, 10.0, true],
  ['zygarch', 'Lícní oblouk', (L, s) => side(L, 'zygion', s), (s) => [s, 0, 0], 7.0, 7.5, 0.35, 0.10, 6.5, true],
  ['temporal', 'Spánek', (L, s) => add(side(L, 'frontotemporale', s), [s * 12, -20, -25]), (s) => [s, 0, 0.2], 14.0, 13.0, 0.25, 0.00, 11.0, true],
  ['supraglenoid', 'Nad kloubem čelisti', (L, s) => add(side(L, 'porion', s), [0, 25, -8]), (s) => [s, 0.3, 0], 6.5, 6.0, 0.10, 0.00, 5.0, true],
  ['mastoid', 'Bradavkový výběžek', (L, s) => side(L, 'mastoidale', s), (s) => [s, -0.3, -0.3], 9.0, 8.0, 0.20, 0.05, 7.0, true],
  ['supraM2', 'Tvář nad stoličkami', (L, s) => [s * 35, -32, 70], (s) => [s, 0, 0.35], 24.0, 23.5, 0.90, 0.25, 20.0, true],
  ['occlusal', 'Tvář v rovině skusu', (L, s) => [s * 38, -48, 60], (s) => [s, 0, 0.3], 20.5, 19.5, 0.85, 0.25, 18.0, true],
  ['subM2', 'Tvář pod stoličkami', (L, s) => [s * 38, -64, 55], (s) => [s, -0.2, 0.3], 18.5, 17.5, 0.75, 0.25, 15.0, true],
  ['ramus', 'Střed ramene čelisti', (L, s) => mix(side(L, 'condylion', s), side(L, 'gonion', s), 0.5), (s) => [s, 0, 0], 17.0, 16.0, 0.60, 0.15, 13.0, true],
  ['gonion', 'Úhel čelisti', (L, s) => side(L, 'gonion', s), (s) => [s, -0.5, -0.2], 13.0, 12.0, 0.70, 0.30, 10.0, true],
  ['mandbody', 'Tělo dolní čelisti', (L, s) => mix(side(L, 'gonion', s), L.pogonion, 0.55), (s) => [s, -0.4, 0.5], 10.5, 10.0, 0.55, 0.25, 9.0, true],
  ['nasalside', 'Boční stěna nosu', (L, s) => add(L.nasion, [s * 9, -12, 0]), (s) => [s * 0.6, 0, 1], 3.5, 3.4, 0.05, 0.00, 3.0, true],
];

export const TISSUE_POINTS = T.map(([id, label, guess, dir, m, f, bmi, age, child, sym]) => ({ id, label, guess, dir, m, f, bmi, age, child, sym }));

/** Obvyklé BMI dospělého podle pohlaví (k němu se vztahují tabulky) a dítěte. */
export const refBmi = (sex, age) => (age < 12 ? 16 : 22.5 + 0.8 * sex);

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/**
 * Tloušťka tkáně v mm pro bod `p` (položka TISSUE_POINTS).
 * sex 0 žena … 1 muž, age v letech, bmi index tělesné hmotnosti.
 */
export function tissueDepth(p, sex, age, bmi) {
  const adult = p.f + (p.m - p.f) * sex;
  let t = adult + p.bmi * (bmi - refBmi(sex, 30));
  if (age > 30) t += (p.age * (age - 30)) / 10;
  // Dítě: z dětských tabulek, k dospělým hodnotám plynule mezi 8 a 18 lety.
  const childT = p.child + 0.6 * p.bmi * (bmi - refBmi(sex, 8));
  t = childT + (t - childT) * smooth((age - 8) / 10);
  return Math.max(0.5 * Math.min(adult, p.child), t);
}
