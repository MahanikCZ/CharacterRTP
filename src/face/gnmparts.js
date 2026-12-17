// Díly hlavy z modelu GNM pro editor: kůže, oči (bělmo, rohovka, duhovka,
// zornice), zuby, dásně a jazyk. Výpočet (napasování na lebku a tvary
// mimiky) běží ve Web Workeru (gnm.worker.js), tady je jen mezipaměť.
import { Mesh } from '../mesh.js';
import { skullGeometry, skullParts } from '../bones/skull.js';

const MM = 0.001; // GNM je v mm, editor v metrech
const cache = new Map();
const pending = new Set();
let requester = null; // (key, G, opts) → výpočet ve Workeru
let topo = null, presetNames = [];

export function setGnmRequester(fn) { requester = fn; }
export function setGnmTopology(t, names) { topo = t; presetNames = names; }
export const gnmPresets = () => presetNames;
export function storeGnm(key, head) {
  pending.delete(key);
  cache.set(key, head);
  if (cache.size > 6) cache.delete(cache.keys().next().value);
}
export const gnmFailed = (key) => pending.delete(key);

// Výrazy (názvy tvarů pro Godot zůstanou anglicky, v editoru česky).
export const EXPRESSION_LABELS = {
  happy: 'Úsměv', smile_wide: 'Široký úsměv', surprise: 'Překvapení (otevřená ústa)', pucker: 'Špulení', funneler: 'Rty do O',
  lips_roll_in: 'Vtažené rty', blow: 'Foukání', suck: 'Nasátí tváří', snarl: 'Cenění zubů', disgust: 'Znechucení',
  corners_down: 'Smutek (koutky dolů)', mouth_left: 'Ústa doleva', mouth_right: 'Ústa doprava', squint: 'Přimhouření',
  wink_left: 'Mrknutí levým', wink_right: 'Mrknutí pravým', compress_face: 'Stažení obličeje', stretch_face: 'Natažení obličeje',
  platysma: 'Napětí krku', tongue_center: 'Jazyk ven',
};

const ETH_OPTIONS = [
  { value: 'auto', label: 'Podle lebky' }, { value: 'WHITE', label: 'Evropské' }, { value: 'BLACK', label: 'Africké' },
  { value: 'ASIAN', label: 'Východoasijské' }, { value: 'MIDDLE_EASTERN', label: 'Blízký východ' },
];

/** Posuvníky rysů: klíč v knihovně → směr v datech GNM (viz tools/face/gnm/feature_dirs.py). */
export const GNM_FEATURES = [
  { key: 'gnNoseLen', dir: 'nos_delka', label: 'Nos: délka' },
  { key: 'gnNoseProj', dir: 'nos_vystouplost', label: 'Nos: vystouplost (jak trčí dopředu)' },
  { key: 'gnNoseW', dir: 'nos_sirka', label: 'Nos: šířka křídel' },
  { key: 'gnNoseTip', dir: 'nos_spicka', label: 'Nos: špička (− dolů, + nahoru)' },
  { key: 'gnNoseBridge', dir: 'nos_hrbet', label: 'Nos: hřbet (− plochý, + vysoký)' },
  { key: 'gnNose', dir: 'nos', label: 'Nos: celkově dlouhý a špičatý' },
  { key: 'gnEyeSpace', dir: 'oci_rozestup', label: 'Oči: rozestup' },
  { key: 'gnEyeDepth', dir: 'oci_hloubka', label: 'Oči: hloubka (− vystouplé, + hluboko)' },
  { key: 'gnEyeTilt', dir: 'oci_sklon', label: 'Oči: sklon (+ vnější koutky nahoru)' },
  { key: 'gnEyeSize', dir: 'oci_velikost', label: 'Oči: otevření' },
  { key: 'gnLids', dir: 'vicka', label: 'Oči: povislá víčka' },
  { key: 'gnBags', dir: 'vacky', label: 'Oči: váčky' },
  { key: 'gnBrow', dir: 'oboci', label: 'Nadočnicové oblouky' },
  { key: 'gnCheek', dir: 'licni_kosti', label: 'Lícní kosti' },
  { key: 'gnLips', dir: 'rty', label: 'Rty: plnost' },
  { key: 'gnMouthW', dir: 'usta_sirka', label: 'Rty: šířka úst' },
  { key: 'gnUpperLip', dir: 'ret_horni_vyska', label: 'Rty: výška horního rtu' },
  { key: 'gnChinProj', dir: 'brada_vysunuti', label: 'Brada: vysunutí' },
  { key: 'gnChinH', dir: 'brada_vyska', label: 'Brada: výška' },
  { key: 'gnChinW', dir: 'brada_sirka', label: 'Brada: šířka' },
  { key: 'gnJawW', dir: 'celist_sirka', label: 'Čelist: šířka' },
];
export const GNM_FEATURE_DEFAULTS = Object.fromEntries(GNM_FEATURES.map((f) => [f.key, 0]));

/** Nastavení z knihovny → varianta lebky a volby napasování. */
function settings(lib) {
  const variant = { sex: lib.gnSex, age: Math.min(30, lib.gnAge), pop: lib.gnPop, indiv: {}, shape: {} };
  const opts = {
    sex: lib.gnSex, age: lib.gnAge, bmi: lib.gnBmi, pop: lib.gnPop, eth: lib.gnEth,
    features: Object.fromEntries(GNM_FEATURES.map((f) => [f.dir, lib[f.key] ?? 0])),
  };
  return { variant, opts };
}
const keyOf = (lib) => JSON.stringify(settings(lib).opts);

export function gnmFor(lib) {
  const key = keyOf(lib);
  if (cache.has(key)) return cache.get(key);
  if (requester && !pending.has(key)) {
    pending.add(key);
    const { variant, opts } = settings(lib);
    const G = skullGeometry(variant);
    const strip = (p) => ({ pos: p.pos, idx: p.idx, grid: p.grid });
    requester(key, { cranium: strip(G.cranium), mandible: strip(G.mandible), inv: G.inv, k: G.k, lm: G.lm }, opts);
  }
  return null;
}

const COLORS = {
  skin: { WHITE: [0.85, 0.66, 0.56], BLACK: [0.45, 0.29, 0.21], ASIAN: [0.84, 0.67, 0.52], MIDDLE_EASTERN: [0.73, 0.53, 0.40] },
  sclera: [0.93, 0.92, 0.89], cornea: null, iris: [0.36, 0.48, 0.58], pupil: [0.06, 0.06, 0.06],
  teeth: [0.94, 0.91, 0.85], gums: [0.71, 0.35, 0.35], tongue: [0.72, 0.38, 0.42],
};
const NAMES = { skin: 'Hlava', sclera: 'Oci_belmo', cornea: 'Oci_rohovka', iris: 'Oci_duhovka', pupil: 'Oci_zornice', teeth: 'Zuby', gums: 'Dasne', tongue: 'Jazyk' };

/**
 * Díly pro náhled a export. Každý díl má vlastní kopii vrcholů (jen ty,
 * které používá) a k ní tvary mimiky (morph targets) pro export do Godotu.
 */
export function gnmParts(lib) {
  const head = gnmFor(lib);
  const { variant } = settings(lib);
  const skull = () => skullParts({ c: [0, 0, 0], s: MM, variant }).map((p) => { p.helper = true; return p; });
  if (!head || !topo) return { parts: skull(), head: null };

  const ei = presetNames.indexOf(lib.gnExpr), amt = lib.gnExprAmt / 100;
  const P = head.positions, morphs = head.morphs; // morphs[i]: Float32Array V*3 (mm)
  const parts = [];
  for (const [g, faces] of Object.entries(topo)) {
    if (!faces.length || (g === 'cornea')) continue; // rohovka je průhledná, v náhledu ani exportu zatím není
    const map = new Map(), vertices = [], ids = [];
    const local = faces.map((f) => f.map((i) => {
      if (!map.has(i)) {
        map.set(i, vertices.length); ids.push(i);
        const e = ei >= 0 ? amt : 0;
        vertices.push([0, 1, 2].map((k) => (P[3 * i + k] + (e ? e * morphs[ei][3 * i + k] : 0)) * MM));
      }
      return map.get(i);
    }));
    const m = new Mesh({ name: NAMES[g], vertices, faces: local, smooth: true });
    m.color = g === 'skin' ? COLORS.skin[head.eth] ?? COLORS.skin.WHITE : COLORS[g];
    // tvary mimiky pro export (v metrech, jen vrcholy dílu)
    m.morphs = presetNames.map((name, j) => {
      const d = new Float32Array(ids.length * 3);
      ids.forEach((id, k) => { for (let c = 0; c < 3; c++) d[3 * k + c] = morphs[j][3 * id + c] * MM; });
      return { name, delta: d };
    });
    parts.push(m);
  }
  const skin = parts[0];
  if (lib.gnView === 'half') {
    skin.viewMesh = new Mesh({ name: 'Hlava_polovina', vertices: skin.vertices, faces: skin.faces.filter((f) => f.every((i) => skin.vertices[i][0] <= 0.0005)), smooth: true });
    skin.viewMesh.color = skin.color;
    parts.push(...skull());
  }
  return { parts, head };
}

export function gnmInfo(head, lib) {
  if (!head) return 'Napasovávám hlavu GNM na lebku… (u nových nastavení to trvá pár sekund)';
  const who = lib.gnSex >= 0.5 ? `muž ${lib.gnAge} let` : `žena ${lib.gnAge} let`;
  return `${who}, BMI ${lib.gnBmi}. Hlava z modelu GNM Head (Google, Apache 2.0) napasovaná na lebku: ` +
    `${head.hits} kolíků tkání zasaženo, průměrná odchylka ${head.residual.toFixed(1)} mm, měřítko ${head.xf.s.toFixed(3)}. ` +
    `Síť: ${(head.positions.length / 3).toLocaleString('cs-CZ')} vrcholů, čtyřúhelníky, oči, zuby, dásně a jazyk. ` +
    `Export obsahuje ${presetNames.length} tvarů mimiky (shape keys) pro Godot.`;
}

export const gnmEthOptions = ETH_OPTIONS;
