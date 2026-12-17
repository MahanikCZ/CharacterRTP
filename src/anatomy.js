/**
 * Anatomická data postavy podle dokumentu „Proporce lidské kostry pro editor“.
 * Všechny hodnoty jsou poměry k výšce postavy H, pokud není uvedeno jinak:
 *  - prsty ruky jsou poměry k délce ruky (R), prsty nohy k délce chodidla (CH),
 *  - heightCm je výška v centimetrech, shinThighRatio a jointScale jsou čisté poměry.
 * Rozmezí [min, max] jsou „realistická“ (pokrývají asi 99 % lidí).
 *
 * notchToNipple je SVISLÝ pokles bradavky pod jamkou hrudní kosti. Klinická
 * míra jamka–bradavka (0.130 H, 21 cm) se měří šikmo po kůži, přes stranu
 * a přes vyklenutí prsu. Po odečtení bočního posunu (polovina rozestupu
 * bradavek, 0.064 H) a vyklenutí zbude svisle asi 0.100 H, takže bradavka
 * leží asi v 0.715 H. To odpovídá výšce hrudního bodu (bustpoint) u žen.
 */

// Lebka: individuální násobky měr (1 = podle pohlaví, věku a populace).
const SKULL_DEFAULTS = { faceWidth: 1, faceHeight: 1, noseWidth: 1, jawWidth: 1, browMm: 0, chinMm: 0, jawMm: 0 };

export const PRESETS = {
  male: {
    label: 'Muž',
    values: {
      heightCm: 175.5, head: 0.130, headWidth: 0.088, headLength: 0.114,
      shoulderWidth: 0.236, chestWidth: 0.165, chestHeight: 0.180, chestDepth: 0.115,
      pelvisWidth: 0.148, pelvisHeight: 0.110, pelvisDepth: 0.100, hipJointSpan: 0.095,
      upperArm: 0.180, forearm: 0.146, hand: 0.108, middleFinger: 0.51,
      hipHeight: 0.520, shinThighRatio: 0.90, foot: 0.152, bigToe: 0.24,
      jointScale: 1, ...SKULL_DEFAULTS, skullSex: 1, skullAge: 25,
    },
    fixed: { shoulderJointSpan: 0.205, ankleHeight: 0.048, spineBottom: 0.575, chinBelowSkullBase: 0.015 },
    ranges: {
      heightCm: [158, 193], head: [0.120, 0.140], shoulderWidth: [0.210, 0.262],
      pelvisWidth: [0.130, 0.170], hipHeight: [0.490, 0.555], upperArm: [0.165, 0.195],
      forearm: [0.132, 0.160], hand: [0.098, 0.118], shinThighRatio: [0.84, 0.98],
      foot: [0.140, 0.165], chestWidth: [0.150, 0.185], chestDepth: [0.100, 0.130],
      hipJointSpan: [0.085, 0.105],
    },
  },
  female: {
    label: 'Žena',
    values: {
      heightCm: 162.6, head: 0.133, headWidth: 0.090, headLength: 0.117,
      shoulderWidth: 0.224, chestWidth: 0.155, chestHeight: 0.165, chestDepth: 0.105,
      pelvisWidth: 0.153, pelvisHeight: 0.110, pelvisDepth: 0.100, hipJointSpan: 0.105,
      upperArm: 0.178, forearm: 0.142, hand: 0.108, middleFinger: 0.51,
      hipHeight: 0.525, shinThighRatio: 0.89, foot: 0.150, bigToe: 0.24,
      breastDiameter: 0.070, notchToNipple: 0.100, nippleSpan: 0.128,
      jointScale: 1, ...SKULL_DEFAULTS, skullSex: 0, skullAge: 25,
    },
    fixed: { shoulderJointSpan: 0.190, ankleHeight: 0.048, spineBottom: 0.580, chinBelowSkullBase: 0.015 },
    ranges: {
      heightCm: [147, 178], head: [0.123, 0.145], shoulderWidth: [0.198, 0.250],
      pelvisWidth: [0.135, 0.175], hipHeight: [0.495, 0.560], upperArm: [0.163, 0.193],
      forearm: [0.128, 0.156], hand: [0.097, 0.120], shinThighRatio: [0.82, 0.96],
      foot: [0.137, 0.163], chestWidth: [0.140, 0.172], chestDepth: [0.092, 0.120],
      hipJointSpan: [0.095, 0.115],
      breastDiameter: [0.051, 0.093], notchToNipple: [0.080, 0.125], nippleSpan: [0.100, 0.155],
    },
  },
  child6: {
    label: 'Dítě 6 let',
    values: {
      heightCm: 116, head: 0.167, headWidth: 0.120, headLength: 0.155,
      shoulderWidth: 0.220, chestWidth: 0.170, chestHeight: 0.160, chestDepth: 0.100,
      pelvisWidth: 0.160, pelvisHeight: 0.105, pelvisDepth: 0.090, hipJointSpan: 0.090,
      upperArm: 0.175, forearm: 0.135, hand: 0.105, middleFinger: 0.51,
      hipHeight: 0.485, shinThighRatio: 0.88, foot: 0.155, bigToe: 0.24,
      // V 6 letech se pohlavní znaky na lebce skoro neprojevují (viz skullvariant.js).
      jointScale: 1, ...SKULL_DEFAULTS, skullSex: 0.5, skullAge: 6,
    },
    fixed: { shoulderJointSpan: 0.190, ankleHeight: 0.050, spineBottom: 0.545, chinBelowSkullBase: 0.017 },
    // Dítě: výška podle růstových grafů (±2,5 SD), ostatní rozmezí mají stejnou
    // šířku jako u muže, posunutou kolem dětských hodnot.
    ranges: { heightCm: [105, 127] },
  },
};

// Rozmezí, která platí pro všechny presety (poměry k R nebo CH, vizuální volby).
const SHARED_RANGES = {
  middleFinger: [0.47, 0.55], bigToe: [0.21, 0.27], jointScale: [0.5, 2],
  // Lebka: pohlaví 0 = žena, 1 = muž; věk v letech (data růstu od 6 let).
  skullSex: [0, 1], skullAge: [6, 30],
  faceWidth: [0.9, 1.1], faceHeight: [0.9, 1.1], noseWidth: [0.85, 1.15], jawWidth: [0.9, 1.1],
  // Tvarové posuny v mm (0 = podle pohlaví, věku a populace).
  browMm: [-3, 4], chinMm: [-5, 5], jawMm: [-6, 6],
};

/** Realistické rozmezí parametru pro daný preset. */
export function rangeFor(presetId, key) {
  const p = PRESETS[presetId];
  if (SHARED_RANGES[key]) return SHARED_RANGES[key];
  if (p.ranges[key]) return p.ranges[key];
  const def = p.values[key];
  // Dítě: šířka rozmezí převzatá od muže, posunutá kolem dětské hodnoty.
  const m = PRESETS.male;
  if (m.ranges[key]) {
    const [lo, hi] = m.ranges[key], md = m.values[key];
    return [+(def + lo - md).toFixed(4), +(def + hi - md).toFixed(4)];
  }
  // Parametry bez zdroje rozmezí (odhad): ±10 % kolem výchozí hodnoty.
  return [+(def * 0.9).toFixed(4), +(def * 1.1).toFixed(4)];
}

/** Sdílené proporce páteře, prstů a chodidla (stejné pro všechny presety). */
export const SHARED = {
  // Podíly délky páteře pro 6 válců: 2 krční, 2 hrudní, 2 bederní.
  spineSegmentShares: [0.101, 0.101, 0.2575, 0.2575, 0.1415, 0.1415],
  // Poloměry válců páteře ×H (krk → bedra).
  spineRadii: [0.012, 0.013, 0.015, 0.016, 0.018, 0.020],
  handCarpus: 0.15, // ×R
  // Prsty ×R: [záprstní kost, základní, (střední), koncový článek]
  fingers: {
    thumb: [0.24, 0.17, 0.14],
    index: [0.33, 0.22, 0.14, 0.10],
    middle: [0.34, 0.24, 0.16, 0.11],
    ring: [0.31, 0.22, 0.15, 0.11],
    little: [0.28, 0.18, 0.11, 0.09],
  },
  palmWidth: 0.45, // ×R
  // Prsty nohy ×CH: [základní, (střední), koncový článek], od palce k malíčku.
  toes: [[0.135, 0.105], [0.110, 0.060, 0.050], [0.100, 0.055, 0.045], [0.090, 0.050, 0.040], [0.075, 0.040, 0.035]],
  mtpFromHeel: [0.73, 0.705, 0.68, 0.655, 0.63], // ×CH, od palce k malíčku
  ankleFromHeel: 0.25, // ×CH
  footWidth: 0.38, // ×CH
};
