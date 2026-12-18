import PHILTRUM from '../assets/gnm_philtrum.json';
// Díly celé postavy pro editor a export: kůže (tělo + hlava v jedné síti),
// oči, zuby, dásně a jazyk. Všechny díly jsou napojené na kostru (Mixamo + oči),
// kůže a ústa nesou i tvary mimiky.
import { Mesh } from '../mesh.js';
import { bodyReady } from './body.js';
import { buildCharacter } from './character.js';
import { gnmFor, gnmTopo, gnmPresets, hexRgb, COLORS } from '../face/gnmparts.js';

const MM = 0.001;
let loader = null, loading = false;
/** fn() načte data těla (mh_body.bin) a pak znovu postaví náhled. */
export function setBodyLoader(fn) { loader = fn; }

const RACE = { eu: { caucasian: 1 }, af: { african: 1 }, ea: { asian: 1 } };
/** BMI → váha MakeHumanu (17 hubená 0, 22 průměr 0,5, 30 obézní 1, 38 až 1,4). */
export function bmiToWeight(b) {
  if (b <= 17) return Math.max(0, (b - 14) / 6);
  if (b <= 22) return 0.5 * (b - 17) / 5;
  if (b <= 30) return 0.5 + 0.5 * (b - 22) / 8;
  return 1 + 0.4 * (b - 30) / 8;
}
export function bodyOptions(lib) {
  return {
    gender: lib.gnSex, age: lib.gnAge, muscle: lib.chMuscle, weight: bmiToWeight(lib.gnBmi), race: RACE[lib.gnPop] ?? RACE.eu,
    local: { 'buttocks-volume': lib.chButt, 'hip-scale-horiz': lib.chHipW, 'hip-scale-depth': lib.chHipD, 'hip-scale-vert': lib.chHipH,
      'hip-waist': lib.chWaist, 'stomach-pregnant': lib.chBelly, 'stomach-tone': lib.chTone },
    braLift: lib.chBraLift, braPush: lib.chBraPush,
    heightMm: lib.chHeight * 10, legs: lib.chLegs, arms: lib.chArms, cup: lib.chCup, firmness: lib.chFirm,
    breast: { 'breast-dist': lib.chBrDist, 'breast-point': lib.chBrPoint, 'breast-trans': lib.chBrTrans, 'breast-volume-vert': lib.chBrVol },
  };
}

/** Žlábek pod nosem (filtrum): posun vrcholů hlavy podél normály, amount 0 = bez úpravy. */
function withPhiltrum(head, amount) {
  if (!amount) return head;
  const P = Float32Array.from(head.positions), { idx, d } = PHILTRUM;
  idx.forEach((v, j) => { for (let k = 0; k < 3; k++) P[3 * v + k] += amount * d[3 * j + k]; });
  return { ...head, positions: P };
}

// Mezipaměť: postava pro danou hlavu a nastavení těla (sešití trvá asi 0,1 s).
const cache = new WeakMap();
function characterFor(head, lib) {
  const o = bodyOptions(lib), key = JSON.stringify(o) + `|${lib.gnPhiltrum}`;
  let m = cache.get(head); if (!m) { m = new Map(); cache.set(head, m); }
  if (!m.has(key)) {
    const ch = buildCharacter(o, withPhiltrum(head, lib.gnPhiltrum ?? 1), gnmTopo());
    // tvary mimiky pro kůži: jen vrcholy hlavy, zbytek nula
    const n = ch.positions.length / 3;
    ch.skinMorphs = [];
    gnmPresets().forEach((name, j) => {
      const d = new Float32Array(n * 3); let any = false;
      for (let g = 0; g < ch.gmap.length; g++) {
        const i = ch.gmap[g]; if (i < 0) continue;
        for (let c = 0; c < 3; c++) { const v = head.morphs[j][3 * g + c] * MM; d[3 * i + c] = v; if (v) any = true; }
      }
      if (any) ch.skinMorphs.push({ name, index: j, delta: d });
    });
    // tvar pro oblečení: ňadra v podprsence (v Godotu 0 = volně, 1 = v podprsence)
    if (ch.bra.some((x) => x)) ch.skinMorphs.push({ name: 'podprsenka', index: -1, delta: ch.bra.map((x) => x * MM) });
    m.set(key, ch);
    if (m.size > 4) m.delete(m.keys().next().value);
  }
  return m.get(key);
}

/** Díly postavy; dokud se hlava nebo data těla počítají, vrací prázdný seznam. */
export function characterParts(lib) {
  if (!bodyReady()) {
    if (loader && !loading) { loading = true; loader(); }
    return { parts: [], ch: null };
  }
  const head = gnmFor(lib), topo = gnmTopo();
  if (!head || !topo) return { parts: [], ch: null };
  const ch = characterFor(head, lib);
  const presetNames = gnmPresets();
  // kosti bez předpony mixamorig: (Godot nepovoluje dvojtečku v názvech uzlů)
  const bones = ch.bones.map((b) => ({ name: b.name.replace('mixamorig:', ''), parent: b.parent, head: b.head.map((x) => x * MM) }));
  const boneIdx = (n) => bones.findIndex((b) => b.name === n);
  const headBone = boneIdx('Head');

  const active = [];
  const ei = presetNames.indexOf(lib.gnExpr);
  if (ei >= 0) active.push([ei, lib.gnExprAmt / 100]);
  const pi = presetNames.indexOf('pupil_dilate');
  if (pi >= 0 && lib.gnPupil) active.push([pi, lib.gnPupil]);

  const parts = [];
  // kůže
  {
    const P = ch.positions, n = P.length / 3, verts = new Array(n);
    const act = active.map(([j, a]) => [ch.skinMorphs.find((m) => m.index === j), a]).filter(([m]) => m);
    if (lib.chBraView === 'on') { const bm = ch.skinMorphs.find((m) => m.name === 'podprsenka'); if (bm) act.push([bm, 1]); }
    for (let i = 0; i < n; i++) {
      let x = P[3 * i] * MM, y = P[3 * i + 1] * MM, z = P[3 * i + 2] * MM;
      for (const [m, a] of act) { x += a * m.delta[3 * i]; y += a * m.delta[3 * i + 1]; z += a * m.delta[3 * i + 2]; }
      verts[i] = [x, y, z];
    }
    const m = new Mesh({ name: 'Telo', vertices: verts, faces: ch.faces, smooth: true });
    m.color = COLORS.skin[head.eth] ?? COLORS.skin.WHITE;
    m.eth = head.eth;
    m.morphs = ch.skinMorphs.map(({ name, delta }) => ({ name, delta }));
    m.skin = { index: ch.skinIndex, weight: ch.skinWeight, bones };
    m.uv = ch.uvs; m.mats = ch.mats; m.matNames = ['Kuze_telo', 'Kuze_hlava', 'Kuze_ruce'];
    parts.push(m);
  }
  // oči, zuby, dásně, jazyk: posunuté s hlavou, celé na jedné kosti
  const H = head.positions, t = ch.headOffset, { groups, toothId, vflags } = topo;
  const at = (i, k) => { let v = H[3 * i + k]; for (const [j, a] of active) v += a * head.morphs[j][3 * i + k]; return (v + t[k]) * MM; };
  const make = (name, faces, color, bone) => {
    if (!faces.length) return;
    const map = new Map(), vertices = [], ids = [];
    const local = faces.map((f) => f.map((i) => {
      if (!map.has(i)) { map.set(i, vertices.length); ids.push(i); vertices.push([at(i, 0), at(i, 1), at(i, 2)]); }
      return map.get(i);
    }));
    const m = new Mesh({ name, vertices, faces: local, smooth: true });
    m.color = color;
    m.morphs = [];
    presetNames.forEach((pname, j) => {
      const d = new Float32Array(ids.length * 3); let any = false;
      ids.forEach((id, k) => { for (let c = 0; c < 3; c++) { const v = head.morphs[j][3 * id + c] * MM; d[3 * k + c] = v; if (v) any = true; } });
      if (any) m.morphs.push({ name: pname, delta: d });
    });
    const index = new Uint16Array(ids.length * 4), weight = new Float32Array(ids.length * 4);
    for (let k = 0; k < ids.length; k++) { index[4 * k] = bone; weight[4 * k] = 1; }
    m.skin = { index, weight, bones };
    parts.push(m);
  };
  const iris = lib.gnIris ? hexRgb(lib.gnIris) : COLORS.iris;
  for (const bit of [8, 16]) {
    let x = 0, c = 0; for (let i = 0; i < vflags.length; i++) if (vflags[i] & bit) { x += H[3 * i]; c++; }
    const sd = x / c + t[0] >= 0 ? 'L' : 'R', bone = boneIdx(sd === 'L' ? 'LeftEye' : 'RightEye');
    const mine = (f) => f.every((i) => vflags[i] & bit);
    make(`Oko_${sd}_belmo`, groups.sclera.filter(mine), COLORS.sclera, bone);
    make(`Oko_${sd}_duhovka`, groups.iris.filter(mine), iris, bone);
    make(`Oko_${sd}_zornice`, groups.pupil.filter(mine), COLORS.pupil, bone);
  }
  const missing = new Set(lib.gnMissing ?? []);
  make('Zuby', groups.teeth.filter((f) => !missing.has(toothId[f[0]])), COLORS.teeth, headBone);
  make('Dasne', groups.gums, COLORS.gums, headBone);
  make('Jazyk', groups.tongue, COLORS.tongue, headBone);
  return { parts, ch };
}

export function characterInfo(lib) {
  if (!bodyReady()) return 'Načítám data těla…';
  const head = gnmFor(lib);
  if (!head) return 'Napasovávám hlavu na lebku… (u nových nastavení to trvá pár sekund)';
  const ch = characterFor(head, lib);
  const who = lib.gnSex >= 0.5 ? `muž ${lib.gnAge} let` : `žena ${lib.gnAge} let`;
  return `${who}, výška ${(ch.heightMm / 10).toFixed(1)} cm, BMI ${lib.gnBmi}. Tělo z MakeHumanu (CC0), hlava GNM (Apache 2.0) ` +
    `napasovaná na lebku a sešitá v krku do jedné sítě kůže (${(ch.positions.length / 3).toLocaleString('cs-CZ')} vrcholů). ` +
    `Kostra: ${ch.bones.length} kostí (názvy jako Mixamo, navíc LeftEye a RightEye pro pohled očí). ` +
    `Tvary mimiky a fonémy jsou v kůži i v ústech${ch.bra.some((x) => x) ? ', v kůži je navíc tvar „podprsenka“ (ňadra zvednutá a stažená k sobě, v Godotu zapneš podle oblečení)' : ''}.`;
}
