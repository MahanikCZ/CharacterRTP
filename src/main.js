import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sections, library, librarySections } from './sections/index.js';
import { loftRings, setFineMeshRequester, storeFineMesh } from './primitives.js';
import PartMeshWorker from './partmesh.worker.js?worker&inline';
import { sectionAt, radiusAt } from './loft.js';
import { PRESETS, rangeFor } from './anatomy.js';
import { buildSkeleton } from './skeleton.js';
import { toGLB, toGLTF, toOBJ } from './export.js';
import { saveFile, saveBeside } from './save.js';
import godotShader from './godot/postava_kuze.gdshader?raw';
import godotScript from './godot/postava_kuze.gd?raw';
import headRegion1 from './assets/skin/head_regions_1.png?url';
import headRegion2 from './assets/skin/head_regions_2.png?url';
import headRegion3 from './assets/skin/head_regions_3.png?url';
import headWrinkles2 from './assets/skin/head_wrinkles_2.png?url';
import { Mesh } from './mesh.js';
import RemeshWorker from './remesh.worker.js?worker&inline';
import { setSkullData } from './bones/skull.js';
import skullBinUrl from './assets/skull.bin?inline';
import skullLandmarks from './assets/skull_landmarks.json';
import FaceWorker from './face/face.worker.js?worker&inline';
import { setFaceRequester, storeFace, faceFailed } from './face/parts.js';
import GnmWorker from './face/gnm.worker.js?worker&inline';
import gnmBinUrl from './assets/gnm_head.bin?url';
import { setGnmRequester, setGnmTopology, storeGnm, gnmFailed, GNM_FEATURE_DEFAULTS } from './face/gnmparts.js';
import mhBodyUrl from './assets/mh_body.bin?url';
import gnmUvUrl from './assets/gnm_uv.bin?url';
import handUvUrl from './assets/hand_uv.bin?url';
import { setGnmUV, setHandUV } from './body/character.js';
import { regionMaterials } from './body/skinpreview.js';
import { skinMaterials, skinMapsReady, SKIN_STATES, EXPR_WRINKLES } from './body/skintex.js';
import { setBodyData } from './body/body.js';
import { setBodyLoader, characterParts } from './body/charparts.js';

// Lebka: binární data jsou vložená přímo v kódu (base64), takže fungují
// v aplikaci i v náhledu bez stahování souborů.
{
  const b64 = skullBinUrl.slice(skullBinUrl.indexOf(',') + 1);
  const bin = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  setSkullData(bin.buffer, skullLandmarks);
}

// ---------- Stav aplikace ----------
const state = {
  selected: 'global', preset: 'male', show: 'skeleton', pose: 'T', tibia: 'organic', skullPop: 'eu', values: {},
  // Nastavení retopologie a exportu (nemění se s presetem).
  // Knihovna procedurálních modelů (ikona knížky).
  lib: { open: false, item: 'tibia', lengthCm: 42.3, thick: 1, side: 'L', rings: 'on', level: 12, profile: 'male', jawDeg: 0, marks: 'on',
    skSex: 1, skAge: 25, skPop: 'eu', skBrow: 0, skChin: 0, skJaw: 0,
    fcSex: 1, fcAge: 30, fcBmi: 23, fcPop: 'eu', fcView: 'skin',
    gnSex: 1, gnAge: 30, gnBmi: 23, gnPop: 'eu', gnEth: 'auto', gnPhiltrum: 1, ...GNM_FEATURE_DEFAULTS, gnExpr: 'none', gnExprAmt: 100, gnView: 'skin', gnIris: '#5a7a95', gnPupil: 0, gnMissing: [],
    chHeight: 178, chMuscle: 0.5, chLegs: 1, chArms: 1, chCup: 0.5, chFirm: 0.5, chBrVol: 0, chBrDist: 0, chBrPoint: 0, chBrTrans: 0, chBraLift: 0.6, chBraPush: 0.5, chBraView: 'off', chSkinView: 'textured', skTone: 'auto', skToneFine: 0, skBlood: 0.5, skFreckles: 0.1, skMoles: 0.3, skAgeSpots: 1, skOil: 0.5, skState: 'fresh', skStateAmt: 1, skWrinkles: 1, skWrFore: 1, skWrEyes: 1, skWrMouth: 1, skWrHands: 1, chButt: 0, chHipW: 0, chHipD: 0, chHipH: 0, chWaist: 0, chBelly: 0, chTone: 0 },
  exp: { view: 'parts', wire: 'on', cellMm: 5, blendCm: 1, content: 'mesh', format: 'glb' },
};
function loadPreset(id) {
  state.preset = id;
  state.values = { ...PRESETS[id].values };
}
loadPreset('male');

/** Délka v cm, ke které je poměr vztažen (H = výška, R = ruka, CH = chodidlo). */
function baseCm(base) {
  const H = state.values.heightCm;
  return { H, R: state.values.hand * H, CH: state.values.foot * H }[base] ?? 1;
}
const isVisible = (p) => !p.femaleOnly || state.preset === 'female';

// ---------- 3D náhled ----------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b2e35);
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
camera.position.set(1.6, 1.5, 3.2);
const controls = new OrbitControls(camera, canvas);
window.__rtp = { camera, controls };
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x404452, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(3, 5, 4);
scene.add(sun);
const grid = new THREE.GridHelper(10, 20, 0x5a606d, 0x3d414b); // čtverec = 50 cm
scene.add(grid);

// polygonOffset: hrany kvádrů se nekreslí přerušovaně přes plochy.
const material = new THREE.MeshStandardMaterial({
  color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
});
const DEFAULT_COLOR = new THREE.Color(0xc9ced8);
/** Geometrie dílu s barvou ve vrcholech (díly bez barvy jsou šedé). */
function coloredGeometry(p) {
  const g = p.toBufferGeometry();
  if (g.attributes.uv) { g.deleteAttribute('uv'); g.clearGroups(); } // náhled jednou barvou (spojí se s ostatními díly)
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  const [r, gg, b] = p.color ?? [DEFAULT_COLOR.r, DEFAULT_COLOR.g, DEFAULT_COLOR.b];
  for (let i = 0; i < n; i++) { c[3 * i] = r; c[3 * i + 1] = gg; c[3 * i + 2] = b; }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
const view = new THREE.Mesh(new THREE.BufferGeometry(), material);
const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x1a1c20 });
// Hrany sítě: jemné, aby z dálky nezačernily celé tělo.
const wireMaterial = new THREE.LineBasicMaterial({ color: 0x3a3f4a, transparent: true, opacity: 0.25, depthWrite: false });
const edges = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMaterial);
const texView = new THREE.Mesh(new THREE.BufferGeometry(), material);
scene.add(view, edges, texView);
const bounds = new THREE.Box3();
// Obrysy průřezů v knihovně (kreslí se přes model, aby byly vidět i uvnitř).
const rings = new THREE.LineSegments(new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0x4fa3ff, depthTest: false, transparent: true, opacity: 0.85 }));
rings.renderOrder = 2;
scene.add(rings);

/** Kontrolní údaje o modelu v knihovně: rozměry průřezů v milimetrech. */
function setLibInfo() {
  const el = document.getElementById('lib-info');
  if (!el) return;
  const m = libModel();
  if (m.info) { el.textContent = m.info(currentParts, state.lib); return; }
  const sh = currentParts[0].shape;
  const mm = (t, phi) => radiusAt(sectionAt(sh.st, t), phi) * sh.sc * 1000;
  const size = (t) => `${(mm(t, 0) + mm(t, Math.PI)).toFixed(1)} × ${(mm(t, Math.PI / 2) + mm(t, -Math.PI / 2)).toFixed(1)} mm`;
  el.textContent = `Délka ${(sh.L * 100).toFixed(1)} cm. Šířka × hloubka: nahoře ${size(0)}, ` +
    `uprostřed ${size(0.5)}, dole ${size(1)}. ${sh.st.length} průřezů, ` +
    `${currentParts[0].vertices.length.toLocaleString('cs-CZ')} vrcholů.`;
}

let currentParts = [];
let version = 0; // zvyšuje se při každé změně postavy
let remeshed = null; // { version, key, mesh } poslední spočtená síť

const libModel = () => library.find((m) => m.id === state.lib.item);
/** Hlavní panel ukazuje kůži (tělo + hlava GNM) místo kostry z primitiv. */
const skinMode = () => !state.lib.open && state.show === 'skin';
/** Nastavení kůže: výška, pohlaví, věk a populace z kostry, zbytek z posuvníků těla a obličeje. */
function skinSettings() {
  const v = state.values, d = PRESETS[state.preset].values;
  return {
    ...state.lib, gnSex: v.skullSex, gnAge: Math.max(18, Math.round(v.skullAge)), gnPop: state.skullPop,
    chHeight: v.heightCm, chLegs: v.hipHeight / d.hipHeight, chArms: (v.upperArm + v.forearm) / (d.upperArm + d.forearm),
  };
}
/** Má se vlastní síť (ne retopologie) ukazovat a exportovat? */
const ownMeshMode = () => (state.lib.open && libModel().ownMesh) || skinMode();

function rebuild() {
  const wasEmpty = currentParts.length === 0;
  if (state.lib.open) {
    // Knihovna: jen jeden procedurální model, stojí svisle nad mřížkou.
    currentParts = libModel().build(state.lib);
  } else if (skinMode()) {
    currentParts = characterParts(skinSettings()).parts;
  } else {
    currentParts = buildSkeleton(state.preset, state.pose, state.values, { tibia: state.tibia, skullPop: state.skullPop });
  }
  version++;
  if (state.exp.view === 'mesh' && !ownMeshMode()) requestRemesh();
  display();
  if (wasEmpty && currentParts.length) frameModel(); // postava se dopočítala až teď
}

/** Nastavení generátoru kůže z posuvníků (stejné pro náhled i export). */
function skinTexOptions(part, forExport = false) {
  const L = state.lib, preset = SKIN_STATES[L.skState]?.s ?? {};
  const st = {}; for (const k in preset) st[k] = preset[k] * L.skStateAmt;
  // vrásky z mimiky: v náhledu podle zvoleného výrazu, do exportu ne (Godot je přidá sám podle tvaru výrazu)
  const ew = forExport ? {} : EXPR_WRINKLES[L.gnExpr] ?? {}, expr = {};
  for (const k in ew) expr[k] = ew[k] * (L.gnExprAmt / 100);
  return {
    tone: L.skTone, toneFine: L.skToneFine, blood: L.skBlood, freckles: L.skFreckles, moles: L.skMoles, ageSpots: L.skAgeSpots, oil: L.skOil,
    age: Math.max(18, state.values.skullAge), eth: part?.eth ?? 'WHITE', state: st,
    philtrum: L.gnPhiltrum, wrinkles: L.skWrinkles, wrFore: L.skWrFore, wrEyes: L.skWrEyes, wrMouth: L.skWrMouth, wrHands: L.skWrHands, expr,
  };
}
/** Materiály s vygenerovanými texturami kůže (null, dokud se mapy načítají). */
function skinTexMaterials(part, now = false) {
  if (!skinMapsReady(() => display())) return null;
  return skinMaterials(skinTexOptions(part, now), () => display(), now);
}

/** Překreslí náhled: kostru z primitiv, nebo spojené tělo (síť čtyřúhelníků). */
function display() {
  // Síť ukážeme jen pokud patří ke stejnému režimu (postava / knihovna).
  const showMesh = state.exp.view === 'mesh' && remeshed && remeshed.lib === state.lib.open && !ownMeshMode();
  // viewMesh: díl se v náhledu ukáže jinak (null = skrytý), exportuje se celý.
  let parts = showMesh ? [remeshed.mesh] : currentParts.map((p) => (p.viewMesh === undefined ? p : p.viewMesh)).filter(Boolean);
  // kůže s mapami oblastí: zvláštní síť s texturami (zbytek se slije jako dřív)
  texView.geometry.dispose();
  texView.geometry = new THREE.BufferGeometry();
  const sv = state.lib.chSkinView;
  const textured = skinMode() && (sv === 'regions' || sv === 'textured') ? parts.find((p) => p.uv) : null;
  const rm = !textured ? null : sv === 'regions' ? regionMaterials(() => display()) : skinTexMaterials(textured);
  if (textured && rm) {
    texView.geometry = textured.toBufferGeometry();
    texView.material = rm;
    parts = parts.filter((p) => p !== textured);
  }
  texView.visible = !!(textured && rm);
  view.geometry.dispose();
  edges.geometry.dispose();
  view.geometry = parts.length ? mergeGeometries(parts.map(coloredGeometry)) : new THREE.BufferGeometry();
  // Hrany: u kostry jen u kvádrů, u sítě všechny (aby byly vidět čtyřúhelníky).
  const own = ownMeshMode(); // hlava s obličejem: vlastní síť čtyřúhelníků
  const lined = showMesh || own ? (state.exp.wire === 'on' ? parts.filter((p) => !p.helper) : []) : parts.filter((p) => !p.smooth);
  edges.geometry = lined.length ? mergeGeometries(lined.map((p) => p.toEdgesGeometry())) : new THREE.BufferGeometry();
  edges.material = showMesh || own ? wireMaterial : edgeMaterial;
  rings.geometry.dispose();
  rings.geometry = new THREE.BufferGeometry();
  if (state.lib.open && libModel().rings && state.lib.rings === 'on') {
    const shape = currentParts[0].shape;
    rings.geometry.setAttribute('position', new THREE.Float32BufferAttribute(loftRings(shape, shape.st.map((x) => x.t)), 3));
  }
  view.geometry.computeBoundingBox();
  bounds.copy(view.geometry.boundingBox);
  if (texView.visible) { texView.geometry.computeBoundingBox(); bounds.union(texView.geometry.boundingBox); }
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 1.8, 0.3)); // model se ještě počítá
  grid.position.y = bounds.min.y - 0.001;

  const size = bounds.getSize(new THREE.Vector3());
  const cm = (m) => (m * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
  const num = (x) => x.toLocaleString('cs-CZ');
  const what = showMesh
    ? `síť: ${num(remeshed.mesh.faces.length)} čtyřúhelníků, ${num(remeshed.mesh.vertices.length)} vrcholů`
    : `${currentParts.length} částí, ${num(currentParts.reduce((n, p) => n + p.vertices.length, 0))} vrcholů`;
  document.getElementById('dims').textContent =
    `${state.lib.open ? libModel().name : PRESETS[state.preset].label} · výška ${cm(size.y)} cm · šířka ${cm(size.x)} cm  |  ${what}`;
  if (state.lib.open) setLibInfo();
}

// ---------- Retopologie (běží na pozadí ve Web Workeru) ----------
let worker = null;
let job = null; // probíhající výpočet { id, version, key, resolve, reject }
let pending = null; // čekající požadavek, spustí se po dokončení
let jobId = 0;
let debounce = null;
const remeshKey = () => `${state.exp.cellMm}|${state.exp.blendCm}`;
const isFresh = () => remeshed && remeshed.version === version && remeshed.key === remeshKey();

function setInfo(text) {
  const el = document.getElementById('remesh-info');
  if (el) el.textContent = text;
}
function infoText() {
  if (job) return 'Počítám síť…';
  if (!remeshed) return 'Síť zatím není spočtená. Zobraz „Spojené tělo“, nebo rovnou exportuj.';
  const m = remeshed.mesh;
  return `${isFresh() ? 'Síť je aktuální' : 'Síť je zastaralá, přepočítá se'}: ${m.faces.length.toLocaleString('cs-CZ')} čtyřúhelníků, ` +
    `${m.vertices.length.toLocaleString('cs-CZ')} vrcholů (výpočet ${(remeshed.ms / 1000).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} s).`;
}

/** Spočítá síť pro aktuální postavu. Vrací Promise s výsledkem. */
function computeRemesh() {
  if (ownMeshMode()) return Promise.reject(new Error('Kůže má vlastní síť, retopologie se nepočítá.'));
  if (isFresh()) return Promise.resolve(remeshed);
  if (job && job.version === version && job.key === remeshKey()) return job.promise;
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    startNext();
  });
}
function startNext() {
  if (job || !pending) return;
  worker ??= new RemeshWorker();
  const { resolve, reject } = pending;
  pending = null;
  const id = ++jobId, t0 = performance.now();
  job = { id, version, key: remeshKey(), lib: state.lib.open };
  job.promise = new Promise((res, rej) => { job.res = res; job.rej = rej; });
  job.promise.then(resolve, reject);
  const H = state.values.heightCm / 100;
  setInfo('Počítám síť…');
  worker.onmessage = (e) => {
    const d = e.data;
    if (d.id !== id) return;
    if (d.type === 'progress') { say(`${d.text}… ${Math.round(d.p * 100)} %`); return; }
    const finished = job;
    job = null;
    if (d.type === 'error') { say(`Retopologie selhala: ${d.message}`); finished.rej(new Error(d.message)); startNext(); return; }
    const vertices = [], normals = [], faces = [];
    for (let i = 0; i < d.positions.length; i += 3) {
      vertices.push([d.positions[i], d.positions[i + 1], d.positions[i + 2]]);
      normals.push([d.normals[i], d.normals[i + 1], d.normals[i + 2]]);
    }
    for (let i = 0; i < d.quads.length; i += 4) faces.push([d.quads[i], d.quads[i + 1], d.quads[i + 2], d.quads[i + 3]]);
    remeshed = {
      version: finished.version, key: finished.key, lib: finished.lib, ms: performance.now() - t0,
      mesh: new Mesh({ name: 'Postava', vertices, faces, smooth: true, normals }),
    };
    say('Síť je hotová');
    setInfo(infoText());
    if (state.exp.view === 'mesh') display();
    finished.res(remeshed);
    if (!isFresh() && state.exp.view === 'mesh') requestRemesh();
    startNext();
  };
  // Postava se posílá jen jako popis těles; hustota a zaoblení v metrech.
  worker.postMessage({
    id, shapes: currentParts.filter((p) => !p.helper).map((p) => p.shape),
    opts: { cell: state.exp.cellMm / 1000, blend: (state.exp.blendCm / 100) * (H / 1.755) },
  });
}
/** Přepočet sítě po změně (s krátkou prodlevou, aby se nepočítalo při každém pohybu posuvníku). */
function requestRemesh() {
  clearTimeout(debounce);
  debounce = setTimeout(() => computeRemesh().catch(() => {}), 350);
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// Vycentrovat kameru na celý model (tlačítko nebo klávesa F).
function frameModel() {
  const sph = bounds.getBoundingSphere(new THREE.Sphere());
  const dir = camera.position.clone().sub(controls.target).normalize();
  const fov = THREE.MathUtils.degToRad(camera.fov / 2);
  const dist = (sph.radius / Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * camera.aspect)))) * 1.15;
  controls.target.copy(sph.center);
  camera.position.copy(sph.center).addScaledVector(dir, dist);
}
document.getElementById('frame').addEventListener('click', frameModel);
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'f' && !['INPUT', 'SELECT'].includes(e.target.tagName)) frameModel();
});

// ---------- Levý panel: sekce ----------
const activeSections = () => (state.lib.open ? librarySections : sections);
const selectedId = () => (state.lib.open ? `lib-${state.lib.item}` : state.selected);

function renderSectionList() {
  document.querySelector('#left h2').textContent = state.lib.open ? 'Knihovna modelů' : 'Sekce';
  const ul = document.getElementById('section-list');
  ul.replaceChildren(...activeSections().map((s) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = s.name;
    b.className = s.id === selectedId() ? 'active' : '';
    b.onclick = () => {
      if (state.lib.open) {
        state.lib.item = s.model.id;
        state.lib.lengthCm = s.model.lengthCm;
        rebuild();
        frameModel();
      } else state.selected = s.id;
      renderSectionList();
      renderProps();
    };
    li.append(b);
    return li;
  }));
}

// ---------- Pravý panel: vlastnosti (generované z definice sekce) ----------
let syncers = []; // funkce, které přepíšou zobrazené hodnoty podle stavu

function renderProps() {
  const section = activeSections().find((s) => s.id === selectedId());
  document.getElementById('props-title').textContent = `Vlastnosti: ${section.name}`;
  const panel = document.getElementById('props');
  panel.replaceChildren();
  syncers = [];

  for (const p of section.props.filter(isVisible)) {
    const wrap = document.createElement('div');
    wrap.className = 'prop';
    panel.append(wrap);
    const store = { state, exp: state.exp, lib: state.lib }[p.store] ?? state.values;

    if (p.type === 'info') {
      wrap.className = 'prop info';
      wrap.id = p.id;
      wrap.textContent = p.id === 'remesh-info' ? infoText() : '';
      if (p.id === 'lib-info') setTimeout(setLibInfo);
      continue;
    }
    if (p.type === 'button') {
      wrap.innerHTML = '<button class="action"></button>';
      const b = wrap.querySelector('button');
      b.textContent = p.label;
      b.addEventListener('click', () => runExport(state.exp.format));
      continue;
    }

    if (p.type === 'color') {
      wrap.innerHTML = '<label><span></span></label><input type="color" />';
      wrap.querySelector('label span').textContent = p.label;
      const inp = wrap.querySelector('input');
      inp.setAttribute('aria-label', p.label);
      inp.value = store[p.key];
      inp.addEventListener('input', () => { store[p.key] = inp.value; rebuild(); });
      continue;
    }
    if (p.type === 'teeth') {
      // chrup: tlačítko na každý zub, vyndaný zub je přeškrtnutý
      wrap.innerHTML = '<label><span></span></label><div class="teeth"></div>';
      wrap.querySelector('label span').textContent = p.label;
      const box = wrap.querySelector('.teeth');
      for (const row of p.rows) {
        const r = document.createElement('div');
        r.className = 'teeth-row';
        for (const n of row) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'tooth';
          b.textContent = n;
          b.title = `Zub ${n}`;
          const sync = () => { const gone = store[p.key].includes(n); b.classList.toggle('gone', gone); b.setAttribute('aria-pressed', gone); };
          b.addEventListener('click', () => {
            store[p.key] = store[p.key].includes(n) ? store[p.key].filter((x) => x !== n) : [...store[p.key], n];
            sync();
            rebuild();
          });
          sync();
          r.append(b);
        }
        box.append(r);
      }
      continue;
    }
    if (p.type === 'select') {
      wrap.innerHTML = '<label><span></span></label><select></select>';
      wrap.querySelector('label span').textContent = p.label;
      const sel = wrap.querySelector('select');
      sel.setAttribute('aria-label', p.label);
      const options = p.options === 'presets'
        ? Object.entries(PRESETS).map(([value, pr]) => ({ value, label: pr.label }))
        : p.options;
      for (const o of options) sel.append(new Option(o.label, o.value));
      sel.value = store[p.key];
      sel.addEventListener('change', () => {
        if (p.key === 'preset') { loadPreset(sel.value); renderProps(); } else store[p.key] = p.number ? Number(sel.value) : sel.value;
        if (p.key === 'show') state.exp.wire = sel.value === 'skin' ? 'off' : 'on'; // hustá síť kůže by s hranami zčernala
        if (p.store === 'lib') { rebuild(); if (p.key === 'level') frameModel(); return; }
        if (p.store === 'exp') {
          if (p.key === 'view' && sel.value === 'mesh') computeRemesh().catch(() => {});
          if (p.key === 'view' || p.key === 'wire') display();
          return;
        }
        rebuild();
        if (p.key === 'preset') frameModel();
      });
      continue;
    }

    wrap.innerHTML = `
      <label><span></span><span class="axis"></span></label>
      <div class="row"><input type="range" /><input type="number" /></div>`;
    const unit = p.base ? 'cm' : p.unit;
    wrap.querySelector('label span').textContent = `${p.label} (${unit})`;
    const hint = wrap.querySelector('.axis');
    const [range, num] = wrap.querySelectorAll('input');
    range.setAttribute('aria-label', p.label);
    num.setAttribute('aria-label', `${p.label}, přesná hodnota`);
    const step = p.base ? 0.1 : p.step;
    const decimals = step < 0.1 ? 2 : 1;

    // Převody mezi uloženým poměrem a zobrazenou hodnotou.
    const toShown = (ratio) => (p.base ? ratio * baseCm(p.base) : ratio);
    const fromShown = (shown) => (p.base ? shown / baseCm(p.base) : shown);

    const limits = () => (p.min !== undefined ? [p.min, p.max] : rangeFor(state.preset, p.key));
    const sync = (except) => {
      const [lo, hi] = limits().map(toShown);
      for (const el of [range, num]) Object.assign(el, { min: lo.toFixed(decimals), max: hi.toFixed(decimals), step });
      const shown = toShown(store[p.key]).toFixed(decimals);
      if (except !== range) range.value = shown;
      if (except !== num) num.value = shown;
      hint.textContent = p.base === 'H' ? `${(store[p.key] * 100).toFixed(1)} % výšky` : '';
    };
    syncers.push(sync);

    const apply = (shown, from) => {
      const [lo, hi] = limits();
      const ratio = Math.min(hi, Math.max(lo, fromShown(Number(shown))));
      if (!Number.isFinite(ratio)) return;
      store[p.key] = ratio;
      for (const s of syncers) s(s === sync ? from : undefined);
      if (p.store === 'exp') { setInfo(infoText()); if (state.exp.view === 'mesh') requestRemesh(); return; }
      rebuild();
    };
    range.addEventListener('input', () => apply(range.value, range));
    num.addEventListener('input', () => { if (num.value !== '') apply(num.value, num); });
    num.addEventListener('change', () => apply(num.value === '' ? toShown(store[p.key]) : num.value, null));
    sync();
  }
}

// ---------- Menu Soubor ----------
const status = document.getElementById('status');
const say = (t) => { status.textContent = t; };
const menuBtn = document.getElementById('menu-file');
const menuList = document.getElementById('menu-file-list');
const setMenu = (open) => { menuList.hidden = !open; menuBtn.setAttribute('aria-expanded', open); };
menuBtn.addEventListener('click', (e) => { e.stopPropagation(); setMenu(menuList.hidden); });
document.addEventListener('click', () => setMenu(false));

const exporters = {
  glb: { fn: toGLB, label: 'glTF binární' },
  gltf: { fn: toGLTF, label: 'glTF' },
  obj: { fn: toOBJ, label: 'Wavefront OBJ' },
};

/** Export podle nastavení v sekci „Retopologie a export“. */
async function runExport(format) {
  if (import.meta.env.VITE_PREVIEW) {
    say('V náhledu v prohlížeči export nejde, funguje v aplikaci.');
    return;
  }
  try {
    // V knihovně se exportuje jen prohlížený model pod svým názvem.
    const label = state.lib.open ? (currentParts.length === 1 ? currentParts[0].name : libModel().name.split(' ')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '')) : 'Postava';
    let parts = currentParts.filter((p) => !p.helper); // kontrolní body se neexportují
    if (ownMeshMode() && !parts.some((p) => p.name === 'Hlava' || p.name === 'Telo')) {
      say('Obličej se ještě počítá, zkus export za chvíli.');
      return;
    }
    if (state.exp.content === 'mesh' && !ownMeshMode()) {
      const mesh = (await computeRemesh()).mesh;
      mesh.name = label;
      parts = [mesh];
    }
    // kůže: textury (barva, lesk, póry) do materiálů Kuze_telo a Kuze_hlava
    const skinPart = ownMeshMode() ? parts.find((p) => p.uv && p.matNames) : null;
    if (skinPart) skinPart.skinMats = skinTexMaterials(skinPart, true);
    const ex = exporters[format];
    const bytes = await ex.fn(parts, label);
    const file = state.lib.open ? (state.lib.item === 'obratel' ? label.toLowerCase() : state.lib.item) : 'postava';
    const where = await saveFile(bytes, `${file}.${format}`, ex.label, format);
    // kůže pro Godot: shader se stavy, skript a mapy oblastí obličeje vedle postavy
    if (where && skinPart?.skinMats && format !== 'obj') {
      const enc = new TextEncoder();
      await saveBeside(where, 'postava_kuze.gdshader', enc.encode(godotShader));
      await saveBeside(where, 'postava_kuze.gd', enc.encode(godotScript));
      for (const [i, url] of [headRegion1, headRegion2, headRegion3].entries()) {
        await saveBeside(where, `postava_kuze_oblasti_${i + 1}.png`, new Uint8Array(await (await fetch(url)).arrayBuffer()));
      }
      await saveBeside(where, 'postava_kuze_vrasky.png', new Uint8Array(await (await fetch(headWrinkles2)).arrayBuffer()));
      say(`Uloženo: ${where} (+ kůže pro Godot: postava_kuze.gd, shader a mapy oblastí)`);
    } else if (where) say(`Uloženo: ${where}`);
  } catch (err) {
    console.error(err);
    say(`Export selhal: ${err?.message ?? err}`);
  }
}

menuList.addEventListener('click', async (e) => {
  const action = e.target.closest('button')?.dataset.action;
  if (!action) return;
  setMenu(false);
  if (action === 'new') {
    loadPreset(state.preset);
    renderProps();
    rebuild();
    say('Nový model');
    return;
  }
  runExport(action.replace('export-', ''));
});

// ---------- Knihovna (ikona knížky) ----------
const libBtn = document.getElementById('library-btn');
libBtn.addEventListener('click', () => {
  state.lib.open = !state.lib.open;
  libBtn.classList.toggle('active', state.lib.open);
  libBtn.setAttribute('aria-pressed', state.lib.open);
  rebuild();
  renderSectionList();
  renderProps();
  frameModel();
  say(state.lib.open ? 'Knihovna: model zobrazený samostatně' : '');
});

// ---------- Měnitelná šířka panelů ----------
for (const sp of document.querySelectorAll('.splitter')) {
  sp.addEventListener('pointerdown', (e) => {
    sp.setPointerCapture(e.pointerId);
    sp.classList.add('drag');
    const side = sp.dataset.side;
    const move = (ev) => {
      const w = side === 'left' ? ev.clientX : window.innerWidth - ev.clientX;
      document.documentElement.style.setProperty(`--${side}-w`, `${Math.min(500, Math.max(150, w))}px`);
    };
    const up = () => { sp.classList.remove('drag'); sp.removeEventListener('pointermove', move); };
    sp.addEventListener('pointermove', move);
    sp.addEventListener('pointerup', up, { once: true });
  });
}

// ---------- Jemné sítě obratlů na pozadí ----------
// Při prvním zobrazení se obratle ukážou v hrubší síti, jemná se dopočítá
// ve Web Workeru a náhled se pak sám obnoví.
{
  // Několik pracovních vláken najednou, aby jemné obratle byly hotové rychle.
  const pool = Array.from({ length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) }, () => new PartMeshWorker());
  let next = 0;
  let pendingParts = 0, refresh = null;
  setFineMeshRequester((key, shape, cell) => {
    const pw = pool[next++ % pool.length];
    pendingParts++;
    pw.postMessage({ key, shape, cell });
  });
  const onFine = (e) => {
    const { key, ...data } = e.data;
    storeFineMesh(key, data);
    pendingParts--;
    clearTimeout(refresh);
    refresh = setTimeout(() => { if (!pendingParts) { rebuild(); say('Obratle jsou v plném rozlišení'); } }, 50);
    if (pendingParts) say(`Dopočítávám jemné tvary obratlů… zbývá ${pendingParts}`);
  };
  for (const pw of pool) pw.onmessage = onFine;
}

// ---------- Obličej z lebky na pozadí ----------
// Počítá se vždy jen jeden obličej; při tažení posuvníku se mezitím
// nahromaděné požadavky zahodí a spočítá se až ten poslední.
{
  let fw = null, busy = false, queued = null;
  const run = ({ key, G, opts }) => {
    fw ??= new FaceWorker();
    busy = true;
    fw.onmessage = (e) => {
      const { key: k, face, error } = e.data;
      busy = false;
      if (error) { faceFailed(k); say(`Obličej se nepovedl: ${error}`); } else storeFace(k, face);
      if (queued) { const q = queued; queued = null; run(q); }
      if (!error && state.lib.open && libModel().ownMesh) { rebuild(); say(queued || busy ? 'Počítám obličej z lebky…' : 'Obličej je hotový'); }
    };
    say('Počítám obličej z lebky…');
    fw.postMessage({ key, G, opts });
  };
  setFaceRequester((key, G, opts) => {
    if (!busy) { run({ key, G, opts }); return; }
    if (queued) faceFailed(queued.key); // zastaralý požadavek
    queued = { key, G, opts };
  });
}

// ---------- Hlava GNM na pozadí ----------
// Data modelu (asi 30 MB) načte Worker sám; napasování na lebku trvá asi sekundu.
{
  let gw = null, busy = false, queued = null;
  const ensure = () => {
    if (gw) return gw;
    gw = new GnmWorker();
    gw.postMessage({ type: 'init', url: new URL(gnmBinUrl, location.href).href });
    return gw;
  };
  const run = ({ key, G, opts }) => {
    ensure();
    busy = true;
    gw.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'topology') { setGnmTopology(d.topology, d.presets); return; }
      busy = false;
      if (d.type === 'error') { gnmFailed(d.key); say(`Hlava GNM se nepovedla: ${d.error}`); } else storeGnm(d.key, d.head);
      if (queued) { const q = queued; queued = null; run(q); }
      if (d.type !== 'error' && ((state.lib.open && libModel().id === 'gnm') || skinMode())) { rebuild(); say(queued || busy ? 'Napasovávám hlavu na lebku…' : 'Hlava je hotová'); }
    };
    say('Napasovávám hlavu na lebku…');
    gw.postMessage({ type: 'fit', key, G, opts });
  };
  setGnmRequester((key, G, opts) => {
    if (!busy) { run({ key, G, opts }); return; }
    if (queued) gnmFailed(queued.key);
    queued = { key, G, opts };
  });
}

// ---------- Data těla (MakeHuman, asi 9 MB) se načtou, až je postava potřeba ----------
setBodyLoader(() => {
  say('Načítám data těla…');
  const get = (url, what) => fetch(new URL(url, location.href).href).then((r) => { if (!r.ok) throw new Error(`${what}: ${r.status}`); return r.arrayBuffer(); });
  Promise.all([get(mhBodyUrl, 'data těla'), get(gnmUvUrl, 'UV hlavy'), get(handUvUrl, 'UV rukou')])
    .then(([b, uv, huv]) => { setGnmUV(uv); setHandUV(huv); setBodyData(b); if (skinMode()) { rebuild(); frameModel(); } say('Data těla načtena'); })
    .catch((e) => say(`Data těla se nenačetla: ${e.message}`));
});

// ---------- Start ----------
renderSectionList();
renderProps();
rebuild();
resize();
frameModel();
