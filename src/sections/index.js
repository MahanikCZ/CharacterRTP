// Sekce v levém panelu a jejich posuvníky. Pravý panel se z těchto definic
// vygeneruje sám. Hodnoty se ukládají jako poměry (viz anatomy.js), posuvníky
// ale ukazují centimetry: base říká, k čemu je poměr vztažen
// (H = výška postavy, R = délka ruky, CH = délka chodidla).

export const sections = [
  {
    id: 'global', name: 'Celkové', props: [
      { key: 'preset', label: 'Postava', type: 'select', options: 'presets' },
      { key: 'pose', label: 'Postoj', type: 'select', options: [{ value: 'T', label: 'T-pose (paže vodorovně)' }, { value: 'A', label: 'A-pose (paže 45° dolů)' }] },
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
      { key: 'hipHeight', label: 'Délka nohou (výška kyčle)', base: 'H' },
      { key: 'shinThighRatio', label: 'Poměr bérec / stehno', unit: '×', step: 0.01 },
      { key: 'foot', label: 'Chodidlo (délka)', base: 'H' },
      { key: 'bigToe', label: 'Délka prstů (palec nohy)', base: 'CH' },
    ],
  },
];
