import { TIBIA } from '../bones/tibia.js';
import { loftBone, sdfPart } from '../primitives.js';
import { buildSpineNatural, spineNaturalLengthMm, SPINE_PROFILES } from '../bones/spine.js';
import { VERTEBRA_NAMES, vertebraParams, vertebraBounds } from '../bones/vertebra.js';

// Sekce v levém panelu a jejich posuvníky. Pravý panel se z těchto definic
// vygeneruje sám. Hodnoty se ukládají jako poměry (viz anatomy.js), posuvníky
// ale ukazují centimetry: base říká, k čemu je poměr vztažen
// (H = výška postavy, R = délka ruky, CH = délka chodidla).

export const sections = [
  {
    id: 'global', name: 'Celkové', props: [
      { key: 'preset', label: 'Postava', type: 'select', store: 'state', options: 'presets' },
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
      { key: 'tibia', label: 'Holenní kost', type: 'select', store: 'state', options: [
        { value: 'organic', label: 'Organický tvar (procedurální)' },
        { value: 'cylinder', label: 'Jednoduchý válec' },
      ] },
      { key: 'hipHeight', label: 'Délka nohou (výška kyčle)', base: 'H' },
      { key: 'shinThighRatio', label: 'Poměr bérec / stehno', unit: '×', step: 0.01 },
      { key: 'foot', label: 'Chodidlo (délka)', base: 'H' },
      { key: 'bigToe', label: 'Délka prstů (palec nohy)', base: 'CH' },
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
      { key: 'profile', label: 'Prohnutí podle postavy', type: 'select', store: 'lib', options: [
        { value: 'male', label: 'Muž' }, { value: 'female', label: 'Žena' }, { value: 'child6', label: 'Dítě 6 let' },
      ] },
      { key: 'lengthCm', label: 'Výška páteře (C1 až S1)', unit: 'cm', min: 30, max: 80, step: 0.1, store: 'lib' },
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
];

export const librarySections = library.map((m) => ({
  id: `lib-${m.id}`, name: m.name, model: m,
  props: [{ type: 'info', id: 'lib-info' }, ...m.props, ...exportProps],
}));
