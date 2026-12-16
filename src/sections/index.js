import { TIBIA } from '../bones/tibia.js';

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
// měnit jeho délku a tloušťku, zobrazit průřezy, spočítat síť a exportovat.
// Nový model se přidá jedním řádkem do tohoto seznamu.
export const library = [
  { id: 'tibia', name: 'Holenní kost (tibia)', stations: TIBIA, lengthCm: 42.3 },
];

const exportProps = sections.find((s) => s.id === 'export').props;
const libraryProps = [
  { type: 'info', id: 'lib-info' },
  { key: 'lengthCm', label: 'Délka modelu', unit: 'cm', min: 15, max: 60, step: 0.1, store: 'lib' },
  { key: 'thick', label: 'Tloušťka', unit: '×', min: 0.5, max: 2, step: 0.01, store: 'lib' },
  { key: 'side', label: 'Strana těla', type: 'select', store: 'lib', options: [
    { value: 'L', label: 'Levá' }, { value: 'R', label: 'Pravá' },
  ] },
  { key: 'rings', label: 'Průřezy (podle kterých model vzniká)', type: 'select', store: 'lib', options: [
    { value: 'on', label: 'Zobrazit průřezy' }, { value: 'off', label: 'Skrýt průřezy' },
  ] },
  ...exportProps,
];
export const librarySections = library.map((m) => ({ id: `lib-${m.id}`, name: m.name, model: m, props: libraryProps }));
