import { SKIN_TONES, SKIN_STATES } from '../body/skintex.js';
import { TIBIA } from '../bones/tibia.js';
import { loftBone, sdfPart } from '../primitives.js';
import { buildSpineNatural, spineNaturalLengthMm, SPINE_PROFILES } from '../bones/spine.js';
import { VERTEBRA_NAMES, vertebraParams, vertebraBounds } from '../bones/vertebra.js';
import { FEMUR_PROFILES, femurBounds } from '../bones/femur.js';
import { FIBULA, fibulaBounds } from '../bones/knee.js';
import { buildSkeleton } from '../skeleton.js';
import { PRESETS } from '../anatomy.js';
import { skullParts, skullGeometry, skullReady } from '../bones/skull.js';
import { POPULATIONS, MEASURES } from '../bones/skullvariant.js';
import { faceParts, faceInfo, faceFor } from '../face/parts.js';
import { gnmParts, gnmInfo, gnmFor, EXPRESSION_LABELS, gnmEthOptions, GNM_FEATURES, TEETH_ROWS } from '../face/gnmparts.js';

const popOptions = Object.entries(POPULATIONS).map(([value, p]) => ({ value, label: p.label }));

// Sekce v levém panelu a jejich posuvníky. Pravý panel se z těchto definic
// vygeneruje sám. Hodnoty se ukládají jako poměry (viz anatomy.js), posuvníky
// ale ukazují centimetry: base říká, k čemu je poměr vztažen
// (H = výška postavy, R = délka ruky, CH = délka chodidla).

export const sections = [
  {
    id: 'global', name: 'Celkové', props: [
      { key: 'preset', label: 'Postava', type: 'select', store: 'state', options: 'presets' },
      { key: 'show', label: 'Zobrazit', type: 'select', store: 'state', options: [
        { value: 'skeleton', label: 'Kostra' },
        { value: 'skin', label: 'Kůže: tělo + hlava s mimikou (kostra pro Godot)' },
      ] },
      { key: 'pose', label: 'Postoj', type: 'select', store: 'state', options: [{ value: 'T', label: 'T-pose (paže vodorovně)' }, { value: 'A', label: 'A-pose (paže 45° dolů)' }] },
      { key: 'heightCm', label: 'Výška postavy', unit: 'cm', step: 0.1 },
      { key: 'jointScale', label: 'Tloušťka kloubů a kostí', unit: '×', step: 0.01 },
    ],
  },
  {
    id: 'head', name: 'Hlava', props: [
      { key: 'head', label: 'Výška hlavy (temeno–brada)', base: 'H' },
      { key: 'headWidth', label: 'Šířka hlavy', base: 'H' },
      { key: 'headLength', label: 'Délka hlavy (čelo–týl)', base: 'H' },
      // Lebka: tvar podle pohlaví, věku a populace (deformace přes měřicí body).
      { key: 'skullSex', label: 'Lebka: pohlavní znaky (0 žena, 1 muž)', unit: '0–1', step: 0.01 },
      { key: 'skullAge', label: 'Lebka: věk', unit: 'roky', step: 0.5 },
      { key: 'skullPop', label: 'Lebka: populace', type: 'select', store: 'state', options: popOptions },
      { key: 'faceWidth', label: 'Lebka: šířka obličeje', unit: '×', step: 0.01 },
      { key: 'faceHeight', label: 'Lebka: výška obličeje', unit: '×', step: 0.01 },
      { key: 'noseWidth', label: 'Lebka: šířka nosního otvoru', unit: '×', step: 0.01 },
      { key: 'jawWidth', label: 'Lebka: šířka dolní čelisti', unit: '×', step: 0.01 },
      { key: 'browMm', label: 'Lebka: nadočnicové oblouky (vystouplost)', unit: 'mm', step: 0.1 },
      { key: 'chinMm', label: 'Lebka: brada (− ustupující, + vysunutá)', unit: 'mm', step: 0.1 },
      { key: 'jawMm', label: 'Lebka: dolní čelist (− předkus, + podkus)', unit: 'mm', step: 0.1 },
    ],
  },
  {
    id: 'torso', name: 'Trup', props: [
      { key: 'shoulderWidth', label: 'Šířka ramen', base: 'H' },
      { key: 'chestWidth', label: 'Hrudní koš: šířka', base: 'H' },
      { key: 'chestHeight', label: 'Hrudní koš: výška', base: 'H' },
      { key: 'chestDepth', label: 'Hrudní koš: hloubka', base: 'H' },
      { key: 'pelvisWidth', label: 'Pánev: šířka', base: 'H' },
      { key: 'hipJointSpan', label: 'Rozestup kyčelních kloubů', base: 'H' },
      { key: 'breastDiameter', label: 'Ňadra: průměr', base: 'H', femaleOnly: true },
      { key: 'notchToNipple', label: 'Ňadra: pokles pod jamkou hrudní kosti (svisle)', base: 'H', femaleOnly: true },
      { key: 'nippleSpan', label: 'Ňadra: rozestup', base: 'H', femaleOnly: true },
    ],
  },
  {
    id: 'arms', name: 'Ruce', props: [
      { key: 'upperArm', label: 'Paže (rameno–loket)', base: 'H' },
      { key: 'forearm', label: 'Předloktí (loket–zápěstí)', base: 'H' },
      { key: 'hand', label: 'Ruka (zápěstí–konec prstů)', base: 'H' },
      { key: 'middleFinger', label: 'Délka prstů (prostředník)', base: 'R' },
    ],
  },
  {
    id: 'legs', name: 'Nohy', props: [
      { key: 'tibia', label: 'Kosti nohou a pánve', type: 'select', store: 'state', options: [
        { value: 'organic', label: 'Organický tvar (procedurální)' },
        { value: 'cylinder', label: 'Jednoduché tvary (válce, koule, kvádr)' },
      ] },
      { key: 'hipHeight', label: 'Délka nohou (výška kyčle)', base: 'H' },
      { key: 'shinThighRatio', label: 'Poměr bérec / stehno', unit: '×', step: 0.01 },
      { key: 'foot', label: 'Chodidlo (délka)', base: 'H' },
      { key: 'bigToe', label: 'Délka prstů (palec nohy)', base: 'CH' },
    ],
  },
  {
    id: 'body', name: 'Tělo (kůže)', props: [
      { key: 'chSkinView', label: 'Náhled kůže', type: 'select', store: 'lib', options: [
        { value: 'textured', label: 'S texturou kůže' },
        { value: 'color', label: 'Jednou barvou' },
        { value: 'regions', label: 'Oblasti pro textury (nos, tváře, rty, víčka…)' }] },
      { key: 'gnBmi', label: 'Postava (BMI: 17 hubená, 22 normální, 30+ obézní)', unit: 'BMI', min: 16, max: 38, step: 0.5, store: 'lib' },
      { key: 'chMuscle', label: 'Svaly (0 slabé, 0,5 průměr, 1 sportovec)', unit: '0–1', min: 0, max: 1.3, step: 0.05, store: 'lib' },
      { key: 'chCup', label: 'Ňadra: velikost (jen u žen; nad 1 extrémně velká, nad 1,5 se uprostřed prolínají)', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'chFirm', label: 'Ňadra: pevnost', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBrVol', label: 'Ňadra: výška posazení (− níž, + výš)', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBrDist', label: 'Ňadra: rozestup', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBrPoint', label: 'Ňadra: špičatost', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBrTrans', label: 'Ňadra: posun nahoru a dolů', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBraLift', label: 'Podprsenka: zvednutí ňader', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBraPush', label: 'Podprsenka: stažení k sobě (push-up)', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBraView', label: 'Náhled ňader', type: 'select', store: 'lib', options: [
        { value: 'off', label: 'Volně (bez podprsenky)' }, { value: 'on', label: 'V podprsence' }] },
      { key: 'chButt', label: 'Zadek: velikost (− menší, + větší)', unit: '×', min: -1, max: 1.5, step: 0.05, store: 'lib' },
      { key: 'chHipW', label: 'Boky: šířka', unit: '×', min: -1, max: 1.5, step: 0.05, store: 'lib' },
      { key: 'chHipD', label: 'Boky: hloubka (předozadní)', unit: '×', min: -1, max: 1.5, step: 0.05, store: 'lib' },
      { key: 'chHipH', label: 'Boky: výška', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
      { key: 'chWaist', label: 'Pas: posazení (− níž, + výš)', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
      { key: 'chBelly', label: 'Břicho: vystouplé / těhotenství', unit: '×', min: -1, max: 1.3, step: 0.05, store: 'lib' },
      { key: 'chTone', label: 'Břicho: pevnost (− povislé, + ploché)', unit: '×', min: -1, max: 1, step: 0.05, store: 'lib' },
    ],
  },
  {
    id: 'skin', name: 'Kůže a textury', props: [
      { key: 'skTone', label: 'Barva pleti', type: 'select', store: 'lib', options: SKIN_TONES },
      { key: 'skToneFine', label: 'Doladění barvy (− světlejší, + tmavší)', unit: '×', min: -0.5, max: 0.5, step: 0.02, store: 'lib' },
      { key: 'skBlood', label: 'Prokrvení (bledá ↔ růžová)', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'skFreckles', label: 'Pihy', unit: '0–1', min: 0, max: 1, step: 0.02, store: 'lib' },
      { key: 'skMoles', label: 'Znaménka', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'skAgeSpots', label: 'Stařecké skvrny (přibývají s věkem po 40)', unit: '×', min: 0, max: 2, step: 0.1, store: 'lib' },
      { key: 'skOil', label: 'Mastnost T-zóny (lesk čela a nosu)', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'skWrinkles', label: 'Vrásky (přibývají s věkem od 25 let)', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'skWrFore', label: 'Vrásky: čelo a mezi obočím', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'skWrEyes', label: 'Vrásky: kolem očí (vějířky, pod očima)', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'skWrMouth', label: 'Vrásky: kolem úst (nosoretní rýha, koutky, nad rtem)', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'skWrHands', label: 'Vrásky: ruce (klouby prstů; rýhy v dlani jsou vždy)', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'skState', label: 'Stav kůže', type: 'select', store: 'lib', options: Object.entries(SKIN_STATES).map(([value, v]) => ({ value, label: v.label })) },
      { key: 'skStateAmt', label: 'Síla stavu', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
    ],
  },
  {
    id: 'face', name: 'Obličej a mimika', props: [
      { key: 'gnEth', label: 'Rysy měkkých tkání obličeje', type: 'select', store: 'lib', options: gnmEthOptions },
      ...GNM_FEATURES.map((f) => ({ key: f.key, label: f.label, unit: '×', min: -1.5, max: 1.5, step: 0.05, store: 'lib' })),
      { key: 'gnPhiltrum', label: 'Žlábek pod nosem (filtrum): 0 žádný, 1 běžný, 2 výrazný', unit: '×', min: 0, max: 2, step: 0.05, store: 'lib' },
      { key: 'gnIris', label: 'Barva duhovky', type: 'color', store: 'lib' },
      { key: 'gnPupil', label: 'Velikost zornic (− úzké, + široké)', unit: '×', min: -1, max: 1.5, step: 0.05, store: 'lib' },
      { key: 'gnMissing', label: 'Zuby (klikni na zub a vyndáš ho, horní řada = horní čelist)', type: 'teeth', rows: TEETH_ROWS, store: 'lib' },
      { key: 'gnExpr', label: 'Mimika a fonémy (náhled)', type: 'select', store: 'lib', options: [{ value: 'none', label: 'Neutrální' },
        ...Object.entries(EXPRESSION_LABELS).map(([value, label]) => ({ value, label }))] },
      { key: 'gnExprAmt', label: 'Síla mimiky', unit: '%', min: 0, max: 150, step: 5, store: 'lib' },
    ],
  },
  {
    id: 'export', name: 'Retopologie a export', props: [
      { key: 'view', label: 'Zobrazit v náhledu', type: 'select', store: 'exp', options: [
        { value: 'parts', label: 'Kostra z primitiv' },
        { value: 'mesh', label: 'Spojené tělo (síť čtyřúhelníků)' },
      ] },
      { key: 'wire', label: 'Čtyřúhelníky v náhledu', type: 'select', store: 'exp', options: [
        { value: 'on', label: 'Zobrazit hrany sítě' },
        { value: 'off', label: 'Skrýt hrany sítě' },
      ] },
      { key: 'cellMm', label: 'Velikost čtyřúhelníku (menší = hustší síť)', unit: 'mm', min: 2, max: 15, step: 0.5, store: 'exp' },
      { key: 'blendCm', label: 'Zaoblení spojů v kloubech', unit: 'cm', min: 0, max: 3, step: 0.1, store: 'exp' },
      { type: 'info', id: 'remesh-info' },
      { key: 'content', label: 'Co exportovat', type: 'select', store: 'exp', options: [
        { value: 'mesh', label: 'Spojené tělo (síť čtyřúhelníků)' },
        { value: 'parts', label: 'Jednotlivé části kostry' },
      ] },
      { key: 'format', label: 'Formát', type: 'select', store: 'exp', options: [
        { value: 'glb', label: 'GLB (glTF binární) – Godot, Unity, Unreal' },
        { value: 'gltf', label: 'glTF (textový)' },
        { value: 'obj', label: 'OBJ (zachová čtyřúhelníky)' },
      ] },
      { type: 'button', label: 'Exportovat', action: 'export' },
    ],
  },
];

// ---------- Knihovna procedurálních modelů ----------
// Každý procedurální model jde prohlédnout samostatně (ikona knížky v liště):
// měnit jeho velikost, spočítat síť a exportovat. Položka knihovny říká:
//   build(lib)  – postaví díly modelu (lib = nastavení z pravého panelu),
//   info(parts) – kontrolní text s rozměry,
//   props       – vlastní posuvníky (pod nimi jsou vždy volby exportu).
const exportProps = sections.find((s) => s.id === 'export').props;
const sideProp = { key: 'side', label: 'Strana těla', type: 'select', store: 'lib', options: [
  { value: 'L', label: 'Levá' }, { value: 'R', label: 'Pravá' },
] };
const profileOptions = [
  { value: 'male', label: 'Muž' }, { value: 'female', label: 'Žena' }, { value: 'child6', label: 'Dítě 6 let' },
];
const mm = (x) => x.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
const spineMm = spineNaturalLengthMm();

export const library = [
  {
    id: 'tibia', name: 'Holenní kost (tibia)', lengthCm: 42.3,
    build: (lib) => [loftBone(`Holenni_${lib.side}`, [0, lib.lengthCm / 100, 0], [0, 0, 0],
      lib.side === 'L' ? 1 : -1, TIBIA, lib.thick)],
    rings: true, // umí ukázat průřezy, ze kterých vzniká
    props: [
      { key: 'lengthCm', label: 'Délka modelu', unit: 'cm', min: 15, max: 60, step: 0.1, store: 'lib' },
      { key: 'thick', label: 'Tloušťka', unit: '×', min: 0.5, max: 2, step: 0.01, store: 'lib' },
      sideProp,
      { key: 'rings', label: 'Průřezy (podle kterých model vzniká)', type: 'select', store: 'lib', options: [
        { value: 'on', label: 'Zobrazit průřezy' }, { value: 'off', label: 'Skrýt průřezy' },
      ] },
    ],
  },
  {
    id: 'pater', name: 'Páteř (24 obratlů)', lengthCm: +(spineMm / 10).toFixed(1),
    build: (lib) => {
      const prof = SPINE_PROFILES[lib.profile] ?? SPINE_PROFILES.male;
      return buildSpineNatural(lib.lengthCm / 100 / spineNaturalLengthMm(prof), prof).parts;
    },
    info: (parts, lib) => {
      const n = (re) => parts.filter((p) => re.test(p.name)).length;
      return `Výška od horní plochy S1 po C1 ${mm(lib.lengthCm)} cm. ${n(/^Obratel_C/)} krčních, ${n(/^Obratel_Th/)} hrudních ` +
        `a ${n(/^Obratel_L/)} bederních obratlů, ${n(/^Plotenka/)} meziobratlových plotének, ` +
        'dole kost křížová s kostrčí. ' + ((pr) => `Prohnutí do S: sklon kosti křížové ${pr.ss}°, bederní lordóza ${pr.ll}°, ` +
        `hrudní kyfóza ${pr.tk}°, krční lordóza ${pr.cl}°.`)(SPINE_PROFILES[lib.profile] ?? SPINE_PROFILES.male);
    },
    props: [
      { key: 'profile', label: 'Prohnutí podle postavy', type: 'select', store: 'lib', options: profileOptions },
      { key: 'lengthCm', label: 'Výška páteře (C1 až S1)', unit: 'cm', min: 30, max: 80, step: 0.1, store: 'lib' },
    ],
  },
  {
    id: 'femur', name: 'Stehenní kost (femur)', lengthCm: 42.2,
    build: (lib) => {
      const fp = { ...(FEMUR_PROFILES[lib.profile] ?? FEMUR_PROFILES.male), side: lib.side === 'L' ? 1 : -1 };
      const L = lib.lengthCm / 100;
      return [sdfPart(`Stehenni_kost_${lib.side}`, 'femur', [0, L, 0], L / fp.L, fp, femurBounds(fp))];
    },
    info: (parts, lib) => {
      const fp = FEMUR_PROFILES[lib.profile] ?? FEMUR_PROFILES.male, k = (lib.lengthCm * 10) / fp.L;
      return `Délka od středu hlavice ke kolenní štěrbině ${mm(lib.lengthCm)} cm. Průměr hlavice ${mm(2 * fp.hr * k)} mm, ` +
        `kolodiafyzární úhel ${fp.nsa}°, anteverze krčku ${fp.av}°, offset ${mm(fp.off * k)} mm, ` +
        `šířka kondylů ${mm(2 * fp.bic * k)} mm. ${parts[0].vertices.length.toLocaleString('cs-CZ')} vrcholů.`;
    },
    props: [
      { key: 'profile', label: 'Postava', type: 'select', store: 'lib', options: profileOptions },
      { key: 'lengthCm', label: 'Délka stehenní kosti', unit: 'cm', min: 20, max: 60, step: 0.1, store: 'lib' },
      sideProp,
    ],
  },
  {
    id: 'fibula', name: 'Lýtková kost (fibula)', lengthCm: 42.3,
    build: (lib) => {
      const fp = { ...FIBULA, side: lib.side === 'L' ? 1 : -1 };
      const L = lib.lengthCm / 100;
      return [sdfPart(`Lytkova_kost_${lib.side}`, 'fibula', [0, L, 0], L / FIBULA.L, fp, fibulaBounds(fp))];
    },
    info: (parts, lib) => `Délka bérce (kolenní štěrbina – kotník) ${mm(lib.lengthCm)} cm. ` +
      `Hlavice asi 2 cm pod kloubní plochou holenní kosti, dřík průměru asi ${mm(13 * lib.lengthCm / 42.3)} mm, ` +
      `zevní kotník sahá asi ${mm(3 * lib.lengthCm / 42.3)} cm pod kotník. ${parts[0].vertices.length.toLocaleString('cs-CZ')} vrcholů.`,
    props: [
      { key: 'lengthCm', label: 'Délka bérce', unit: 'cm', min: 20, max: 60, step: 0.1, store: 'lib' },
      sideProp,
    ],
  },
  {
    id: 'koleno', name: 'Koleno a bérec', lengthCm: 0,
    // Levá noha zvolené postavy: stehenní, holenní a lýtková kost, čéška a menisky.
    build: (lib) => {
      const id = lib.profile ?? 'male';
      return buildSkeleton(id, 'A', { ...PRESETS[id].values }, { tibia: 'organic' })
        .filter((p) => /^(Stehenni_kost|Holenni_kost|Lytkova_kost|Cecka|Menisky)_L$/.test(p.name));
    },
    info: (parts, lib) => `${PRESETS[lib.profile ?? 'male'].label}, levá noha. Kolenní kloub: kondyly stehenní kosti ` +
      'sedí na holenní kosti, mezi nimi jsou menisky (vnitřní tvaru C, zevní téměř O), vpředu čéška. ' +
      'Lýtková kost leží zevně vzadu, nahoře se dotýká holenní kosti a dole tvoří zevní kotník.',
    props: [
      { key: 'profile', label: 'Postava', type: 'select', store: 'lib', options: profileOptions },
    ],
  },
  {
    id: 'hrudnik', name: 'Hrudní koš a ramena', lengthCm: 0,
    // Žebra, chrupavky, hrudní kost, hrudní obratle, klíční kosti, lopatky a horní část pažních kostí.
    build: (lib) => {
      const id = lib.profile ?? 'male';
      return buildSkeleton(id, 'A', { ...PRESETS[id].values }, { tibia: 'organic' })
        .filter((p) => /^(Zebro|Chrupavka|Hrudni_kost|Obratel_(Th|C7)|Plotenka_(Th|C7)|Klicni_kost|Lopatka|Pazni_kost)/.test(p.name));
    },
    info: (parts, lib) => {
      const pr = PRESETS[lib.profile ?? 'male'];
      const n = (re) => parts.filter((p) => re.test(p.name)).length;
      return `${pr.label}. ${n(/^Zebro/) / 2} párů žeber: 7 pravých (chrupavkou k hrudní kosti), 3 nepravá ` +
        '(k chrupavce nad sebou, žeberní oblouk) a 2 volná. Hrudní kost s rukojetí, tělem a mečovitým výběžkem, ' +
        'klíční kosti tvaru S, lopatky s kloubní jamkou a hlavice pažních kostí. ' +
        (lib.profile === 'female' ? 'Žena: menší hrudník, kratší hrudní kost, menší hlavice pažní kosti.'
          : lib.profile === 'child6' ? 'Dítě: žebra víc vodorovná, hrudník kulatější.' : '');
    },
    props: [
      { key: 'profile', label: 'Postava', type: 'select', store: 'lib', options: profileOptions },
    ],
  },
  {
    id: 'panev', name: 'Pánev a kyčelní klouby', lengthCm: 0,
    // Pánev s kostí křížovou, posledními bederními obratli a stehenními kostmi,
    // vyříznutá z kostry zvolené postavy (A-pose, výchozí rozměry).
    build: (lib) => {
      const id = lib.profile ?? 'male';
      const parts = buildSkeleton(id, 'A', { ...PRESETS[id].values }, { tibia: 'organic' })
        .filter((p) => /^(Panev|Kost_krizova|Obratel_L[345]|Plotenka_L[345]|Plotenka_L5_S1|Stehenni_kost)/.test(p.name));
      return parts;
    },
    info: (parts, lib) => {
      const pr = PRESETS[lib.profile ?? 'male'];
      const H = pr.values.heightCm;
      return `${pr.label}, výška ${mm(H)} cm. Šířka pánve (hřebeny) ${mm(pr.values.pelvisWidth * H)} cm, ` +
        `vzdálenost kyčelních kloubů ${mm(pr.values.hipJointSpan * H)} cm. ` +
        (lib.profile === 'female' ? 'Ženská pánev: širší a nižší, sedací hrboly dál od sebe, tupý podsponový úhel.'
          : lib.profile === 'child6' ? 'Dětská pánev: zatím zmenšený mužský tvar.'
            : 'Mužská pánev: vyšší a užší, ostrý podsponový úhel, sedací trny víc dovnitř.');
    },
    props: [
      { key: 'profile', label: 'Postava', type: 'select', store: 'lib', options: profileOptions },
    ],
  },
  {
    id: 'obratel', name: 'Obratel', lengthCm: 100, // lengthCm tu znamená měřítko v %
    build: (lib) => {
      const p = vertebraParams(lib.level);
      return [sdfPart(`Obratel_${VERTEBRA_NAMES[lib.level]}`, 'vert', [0, 0, 0], lib.lengthCm / 100 / 1000, p, vertebraBounds(p))];
    },
    info: (parts, lib) => {
      const p = vertebraParams(lib.level), k = lib.lengthCm / 100;
      const kind = { atlas: 'nosič (atlas): prstenec bez těla', axis: 'čepovec (axis): se zubem nahoru' }[p.kind]
        ?? 'tělo obratle, oblouk, trnový a příčné výběžky, kloubní plošky';
      return `${VERTEBRA_NAMES[lib.level]} – ${kind}. Tělo ${mm(2 * p.bw * k)} × ${mm(2 * p.bd * k)} mm, ` +
        `výška ${mm(2 * p.bh * k)} mm, ploténka pod ním ${mm(p.disc * k)} mm. ${parts[0].vertices.length.toLocaleString('cs-CZ')} vrcholů.`;
    },
    props: [
      { key: 'level', label: 'Který obratel', type: 'select', store: 'lib', number: true,
        options: VERTEBRA_NAMES.map((n, i) => ({ value: String(i), label: n })) },
      { key: 'lengthCm', label: 'Měřítko', unit: '%', min: 50, max: 200, step: 1, store: 'lib' },
    ],
  },
  {
    id: 'ruka', name: 'Loket, předloktí a ruka', lengthCm: 0,
    // Konec pažní kosti, loketní a vřetenní kost, zápěstí (jeden blok), záprstí a prsty.
    build: (lib) => {
      const id = lib.profile ?? 'male';
      return buildSkeleton(id, 'A', { ...PRESETS[id].values }, { tibia: 'organic' })
        .filter((p) => /_L$/.test(p.name) && /^(Pazni_kost|Loketni_kost|Vretenni_kost|Zapestni_kosti|Zaprstni_kost|Prst_(?!nohy))/.test(p.name));
    },
    info: (parts, lib) => {
      const pr = PRESETS[lib.profile ?? 'male'], H = pr.values.heightCm;
      return `${pr.label}, levá paže. Předloktí ${mm(pr.values.forearm * H)} cm, ruka ${mm(pr.values.hand * H)} cm. ` +
        'Loketní kost obemyká kladku pažní kosti, vřetenní kost leží pod její hlavičkou; předloktí je v pronaci ' +
        '(dlaň dolů), takže se kosti kříží. Zápěstí je zjednodušené do jednoho bloku, ' +
        `ruka má 5 záprstních kostí a 14 článků prstů (${parts.length} dílů).`;
    },
    props: [{ key: 'profile', label: 'Postava', type: 'select', store: 'lib', options: profileOptions }],
  },
  {
    id: 'chodidlo', name: 'Kotník a chodidlo', lengthCm: 0,
    // Dolní konce bércových kostí, zánártí (jeden blok), nártní kosti a prsty.
    build: (lib) => {
      const id = lib.profile ?? 'male';
      return buildSkeleton(id, 'A', { ...PRESETS[id].values }, { tibia: 'organic' })
        .filter((p) => /_L$/.test(p.name) && /^(Holenni_kost|Lytkova_kost|Zanartni_kosti|Nartni_kost|Prst_nohy)/.test(p.name));
    },
    info: (parts, lib) => {
      const pr = PRESETS[lib.profile ?? 'male'], H = pr.values.heightCm;
      return `${pr.label}, levá noha. Chodidlo ${mm(pr.values.foot * H)} cm. Hlezenní kost s kladkou pod holenní kostí ` +
        'mezi oběma kotníky, patní kost, kost loďkovitá, krychlová a klínové jsou zjednodušené do jednoho bloku. ' +
        `Podélná klenba, 5 nártních kostí a 14 článků prstů (${parts.length} dílů).`;
    },
    props: [{ key: 'profile', label: 'Postava', type: 'select', store: 'lib', options: profileOptions }],
  },
  {
    id: 'lebka', name: 'Lebka a dolní čelist', lengthCm: 100, // lengthCm tu znamená měřítko v %
    // Lebka ze skutečného modelu (mm, frankfurtská rovina) s oddělenou čelistí
    // a kraniometrickými body, ze kterých se později budou počítat varianty.
    build: (lib) => (skullReady()
      ? skullParts({
        c: [0, 0, 0], s: lib.lengthCm / 100 / 1000, jaw: (lib.jawDeg * Math.PI) / 180,
        markers: lib.marks === 'on', markerR: 2.2, variant: libSkullVariant(lib),
      })
      : []),
    info: (parts, lib) => {
      if (!skullReady()) return 'Lebka není načtená.';
      const G = skullGeometry(libSkullVariant(lib)), L = G.lm;
      const k = lib.lengthCm / 100, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * k;
      const n = parts.filter((p) => p.helper).length;
      const who = lib.skAge < 18 ? `dítě ${mm(lib.skAge)} let` : lib.skSex >= 0.5 ? 'dospělý muž' : 'dospělá žena';
      // Kontrola: dosažený poměr míry proti výchozí lebce (cíl je v závorce, liší-li se).
      const res = G.result;
      const ratios = res ? ' Poměry k výchozí lebce: ' + ['GOL', 'XCB', 'ZYB', 'NPH', 'NLB', 'BPL', 'GOG']
        .map((m) => {
          const a = res.achieved[m], t = res.ratio[m];
          return `${m} ${(a * 100).toFixed(0)} %${Math.abs(a - t) > 0.005 ? ` (cíl ${(t * 100).toFixed(0)} %)` : ''}`;
        }).join(', ') + '.' : '';
      return `${who}, ${POPULATIONS[lib.skPop]?.label.toLowerCase() ?? ''}. ` +
        `Délka lebky (${MEASURES.GOL.label.split(' (')[1].slice(0, -1)}) ${mm(d(L.glabella, L.opisthocranion))} mm, ` +
        `šířka (euryon) ${mm(d(L.euryon_L, L.euryon_R))} mm, šířka obličeje (zygion) ${mm(d(L.zygion_L, L.zygion_R))} mm, ` +
        `výška basion – bregma ${mm(d(L.basion, L.bregma))} mm, nasion – prosthion ${mm(d(L.nasion, L.prosthion))} mm.` +
        ratios + ' ' +
        (n ? `Kuličky jsou měřicí body (${n}); do exportu ani do spojeného těla nejdou.` : '') +
        ` Lebka ${parts[0].faces.length.toLocaleString('cs-CZ')} a čelist ${parts[1].faces.length.toLocaleString('cs-CZ')} trojúhelníků.`;
    },
    props: [
      { key: 'skSex', label: 'Pohlavní znaky (0 žena, 1 muž)', unit: '0–1', min: 0, max: 1, step: 0.01, store: 'lib' },
      { key: 'skAge', label: 'Věk', unit: 'roky', min: 6, max: 30, step: 0.5, store: 'lib' },
      { key: 'skPop', label: 'Populace', type: 'select', store: 'lib', options: popOptions },
      { key: 'skBrow', label: 'Nadočnicové oblouky (vystouplost)', unit: 'mm', min: -3, max: 4, step: 0.1, store: 'lib' },
      { key: 'skChin', label: 'Brada (− ustupující, + vysunutá)', unit: 'mm', min: -5, max: 5, step: 0.1, store: 'lib' },
      { key: 'skJaw', label: 'Dolní čelist (− předkus, + podkus)', unit: 'mm', min: -6, max: 6, step: 0.1, store: 'lib' },
      { key: 'jawDeg', label: 'Otevření úst', unit: '°', min: 0, max: 35, step: 1, store: 'lib' },
      { key: 'marks', label: 'Měřicí body', type: 'select', store: 'lib', options: [
        { value: 'on', label: 'Zobrazit' }, { value: 'off', label: 'Skrýt' },
      ] },
      { key: 'lengthCm', label: 'Měřítko', unit: '%', min: 50, max: 150, step: 1, store: 'lib' },
    ],
  },
  {
    id: 'oblicej', name: 'Hlava s obličejem (neutrální)', lengthCm: 100,
    // Forenzní rekonstrukce: kolíky tloušťky tkání na lebce, z nich povrch
    // kůže a na něm pevná šablona sítě s kruhy hran kolem očí a úst.
    ownMesh: true, // exportuje se vlastní síť (ne retopologie ze vzdálenostního pole)
    build: (lib) => (skullReady() ? faceParts(lib).parts : []),
    info: (parts, lib) => (skullReady() ? faceInfo(faceFor(lib), lib) : 'Lebka není načtená.'),
    props: [
      { key: 'fcSex', label: 'Pohlaví (0 žena, 1 muž)', unit: '0–1', min: 0, max: 1, step: 0.01, store: 'lib' },
      { key: 'fcAge', label: 'Věk', unit: 'roky', min: 6, max: 80, step: 1, store: 'lib' },
      { key: 'fcBmi', label: 'Postava (BMI: 17 hubená, 22 normální, 30+ obézní)', unit: 'BMI', min: 16, max: 38, step: 0.5, store: 'lib' },
      { key: 'fcPop', label: 'Populace (tvar lebky)', type: 'select', store: 'lib', options: popOptions },
      { key: 'fcView', label: 'Zobrazit', type: 'select', store: 'lib', options: [
        { value: 'skin', label: 'Kůže' },
        { value: 'half', label: 'Polovina kůže, lebka a kolíky tkání' },
        { value: 'pegs', label: 'Jen lebka a kolíky tkání' },
      ] },
    ],
    exportProps: exportProps.filter((p) => p.key === 'format' || p.type === 'button'),
  },
  {
    id: 'gnm', name: 'Hlava GNM z lebky (s mimikou)', lengthCm: 100,
    // Statistický model hlavy GNM Head (Google, Apache 2.0) napasovaný na
    // kolíky tloušťky tkání lebky. Obsahuje oči, zuby, jazyk a tvary mimiky.
    ownMesh: true,
    build: (lib) => (skullReady() ? gnmParts(lib).parts : []),
    info: (parts, lib) => (skullReady() ? gnmInfo(gnmFor(lib), lib) : 'Lebka není načtená.'),
    props: [
      { key: 'gnSex', label: 'Pohlaví (0 žena, 1 muž)', unit: '0–1', min: 0, max: 1, step: 0.05, store: 'lib' },
      { key: 'gnAge', label: 'Věk (tloušťka tkání)', unit: 'roky', min: 18, max: 80, step: 1, store: 'lib' },
      { key: 'gnBmi', label: 'Postava (BMI: 17 hubená, 22 normální, 30+ obézní)', unit: 'BMI', min: 16, max: 38, step: 0.5, store: 'lib' },
      { key: 'gnPop', label: 'Populace (tvar lebky)', type: 'select', store: 'lib', options: popOptions },
      { key: 'gnEth', label: 'Rysy měkkých tkání', type: 'select', store: 'lib', options: gnmEthOptions },
      ...GNM_FEATURES.map((f) => ({ key: f.key, label: f.label, unit: '×', min: -1.5, max: 1.5, step: 0.05, store: 'lib' })),
      { key: 'gnIris', label: 'Barva duhovky', type: 'color', store: 'lib' },
      { key: 'gnPupil', label: 'Velikost zornic (− úzké, + široké)', unit: '×', min: -1, max: 1.5, step: 0.05, store: 'lib' },
      { key: 'gnMissing', label: 'Zuby (klikni na zub a vyndáš ho, horní řada = horní čelist)', type: 'teeth', rows: TEETH_ROWS, store: 'lib' },
      { key: 'gnExpr', label: 'Mimika a fonémy (náhled)', type: 'select', store: 'lib', options: [{ value: 'none', label: 'Neutrální' },
        ...Object.entries(EXPRESSION_LABELS).map(([value, label]) => ({ value, label }))] },
      { key: 'gnExprAmt', label: 'Síla mimiky', unit: '%', min: 0, max: 150, step: 5, store: 'lib' },
      { key: 'gnView', label: 'Zobrazit', type: 'select', store: 'lib', options: [
        { value: 'skin', label: 'Hlava' },
        { value: 'half', label: 'Polovina hlavy a lebka' },
        { value: 'mouth', label: 'Jen zuby, jazyk a oči' },
      ] },
    ],
    exportProps: exportProps.filter((p) => p.key === 'format' || p.type === 'button'),
  },
];

/** Varianta lebky z nastavení knihovny. */
function libSkullVariant(lib) {
  return { sex: lib.skSex, age: lib.skAge, pop: lib.skPop, indiv: {}, shape: { brow: lib.skBrow, chin: lib.skChin, jaw: lib.skJaw } };
}

export const librarySections = library.map((m) => ({
  id: `lib-${m.id}`, name: m.name, model: m,
  props: [{ type: 'info', id: 'lib-info' }, ...m.props, ...(m.exportProps ?? exportProps)],
}));
