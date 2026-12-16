import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sections } from './sections/index.js';
import { PRESETS, rangeFor } from './anatomy.js';
import { buildSkeleton } from './skeleton.js';
import { toGLB, toGLTF, toOBJ } from './export.js';
import { saveFile } from './save.js';

// ---------- Stav aplikace ----------
const state = { selected: 'global', preset: 'male', pose: 'T', values: {} };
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
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x404452, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(3, 5, 4);
scene.add(sun);
const grid = new THREE.GridHelper(10, 20, 0x5a606d, 0x3d414b); // čtverec = 50 cm
scene.add(grid);

// polygonOffset: hrany kvádrů se nekreslí přerušovaně přes plochy.
const material = new THREE.MeshStandardMaterial({
  color: 0xc9ced8, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
});
const view = new THREE.Mesh(new THREE.BufferGeometry(), material);
const edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1a1c20 }));
scene.add(view, edges);
const bounds = new THREE.Box3();

let currentParts = [];
function rebuild() {
  currentParts = buildSkeleton(state.preset, state.pose, state.values);
  // V náhledu spojíme všechny části do jedné geometrie (rychlejší kreslení).
  view.geometry.dispose();
  edges.geometry.dispose();
  view.geometry = mergeGeometries(currentParts.map((p) => p.toBufferGeometry()));
  const boxes = currentParts.filter((p) => !p.smooth).map((p) => p.toEdgesGeometry());
  edges.geometry = boxes.length ? mergeGeometries(boxes) : new THREE.BufferGeometry();
  view.geometry.computeBoundingBox();
  bounds.copy(view.geometry.boundingBox);
  grid.position.y = bounds.min.y - 0.001;

  const size = bounds.getSize(new THREE.Vector3());
  const cm = (m) => (m * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
  const verts = currentParts.reduce((n, p) => n + p.vertices.length, 0);
  document.getElementById('dims').textContent =
    `${PRESETS[state.preset].label} · výška ${cm(size.y)} cm · šířka ${cm(size.x)} cm  |  ` +
    `${currentParts.length} částí, ${verts.toLocaleString('cs-CZ')} vrcholů`;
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
  const dist = (sph.radius / Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * camera.aspect)))) * 1.05;
  controls.target.copy(sph.center);
  camera.position.copy(sph.center).addScaledVector(dir, dist);
}
document.getElementById('frame').addEventListener('click', frameModel);
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'f' && !['INPUT', 'SELECT'].includes(e.target.tagName)) frameModel();
});

// ---------- Levý panel: sekce ----------
function renderSectionList() {
  const ul = document.getElementById('section-list');
  ul.replaceChildren(...sections.map((s) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = s.name;
    b.className = s.id === state.selected ? 'active' : '';
    b.onclick = () => { state.selected = s.id; renderSectionList(); renderProps(); };
    li.append(b);
    return li;
  }));
}

// ---------- Pravý panel: vlastnosti (generované z definice sekce) ----------
let syncers = []; // funkce, které přepíšou zobrazené hodnoty podle stavu

function renderProps() {
  const section = sections.find((s) => s.id === state.selected);
  document.getElementById('props-title').textContent = `Vlastnosti: ${section.name}`;
  const panel = document.getElementById('props');
  panel.replaceChildren();
  syncers = [];

  for (const p of section.props.filter(isVisible)) {
    const wrap = document.createElement('div');
    wrap.className = 'prop';
    panel.append(wrap);

    if (p.type === 'select') {
      wrap.innerHTML = '<label><span></span></label><select></select>';
      wrap.querySelector('label span').textContent = p.label;
      const sel = wrap.querySelector('select');
      sel.setAttribute('aria-label', p.label);
      const options = p.options === 'presets'
        ? Object.entries(PRESETS).map(([value, pr]) => ({ value, label: pr.label }))
        : p.options;
      for (const o of options) sel.append(new Option(o.label, o.value));
      sel.value = state[p.key];
      sel.addEventListener('change', () => {
        if (p.key === 'preset') { loadPreset(sel.value); renderProps(); } else state[p.key] = sel.value;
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

    const sync = (except) => {
      const [lo, hi] = rangeFor(state.preset, p.key).map(toShown);
      for (const el of [range, num]) Object.assign(el, { min: lo.toFixed(decimals), max: hi.toFixed(decimals), step });
      const shown = toShown(state.values[p.key]).toFixed(decimals);
      if (except !== range) range.value = shown;
      if (except !== num) num.value = shown;
      hint.textContent = p.base === 'H' ? `${(state.values[p.key] * 100).toFixed(1)} % výšky` : '';
    };
    syncers.push(sync);

    const apply = (shown, from) => {
      const [lo, hi] = rangeFor(state.preset, p.key);
      const ratio = Math.min(hi, Math.max(lo, fromShown(Number(shown))));
      if (!Number.isFinite(ratio)) return;
      state.values[p.key] = ratio;
      for (const s of syncers) s(s === sync ? from : undefined);
      rebuild();
    };
    range.addEventListener('input', () => apply(range.value, range));
    num.addEventListener('input', () => { if (num.value !== '') apply(num.value, num); });
    num.addEventListener('change', () => apply(num.value === '' ? toShown(PRESETS[state.preset].values[p.key]) : num.value, null));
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
  'export-glb': { fn: toGLB, ext: 'glb', label: 'glTF binární' },
  'export-gltf': { fn: toGLTF, ext: 'gltf', label: 'glTF' },
  'export-obj': { fn: toOBJ, ext: 'obj', label: 'Wavefront OBJ' },
};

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
  const ex = exporters[action];
  if (import.meta.env.VITE_PREVIEW) {
    say('V náhledu v prohlížeči export nejde, funguje v aplikaci.');
    return;
  }
  try {
    const name = 'postava';
    const bytes = await ex.fn(currentParts, 'Postava');
    const where = await saveFile(bytes, `${name}.${ex.ext}`, ex.label, ex.ext);
    if (where) say(`Uloženo: ${where}`);
  } catch (err) {
    console.error(err);
    say(`Export selhal: ${err?.message ?? err}`);
  }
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

// ---------- Start ----------
renderSectionList();
renderProps();
rebuild();
resize();
frameModel();
