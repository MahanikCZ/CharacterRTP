import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sections } from './sections/index.js';
import { toGLB, toGLTF, toOBJ } from './export.js';
import { saveFile } from './save.js';

// ---------- Stav aplikace ----------
const state = {
  selected: sections[0].id,
  values: {}, // values[sectionId][propKey]
};
function resetValues() {
  for (const s of sections) {
    state.values[s.id] = Object.fromEntries(s.props.map((p) => [p.key, p.default]));
  }
}
resetValues();
const currentSection = () => sections.find((s) => s.id === state.selected);

// ---------- 3D náhled ----------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b2e35);

const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
camera.position.set(3.2, 2.4, 3.6);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.target.set(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x404452, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(4, 6, 3);
scene.add(sun);

const grid = new THREE.GridHelper(20, 20, 0x5a606d, 0x3d414b); // čtverec = 1 m
scene.add(grid);
scene.add(new THREE.AxesHelper(1.5)); // červená X, zelená Y, modrá Z

const material = new THREE.MeshStandardMaterial({ color: 0xb8bec9, roughness: 0.6, metalness: 0 });
const model = new THREE.Mesh(new THREE.BufferGeometry(), material);
const edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1a1c20 }));
scene.add(model, edges);

let currentMesh = null;
function rebuild() {
  const section = currentSection();
  const values = state.values[section.id];
  currentMesh = section.build(values);
  model.geometry.dispose();
  edges.geometry.dispose();
  model.geometry = currentMesh.toBufferGeometry();
  edges.geometry = currentMesh.toEdgesGeometry();
  // Mřížka vždy pod spodní plochou kvádru.
  grid.position.y = model.geometry.boundingBox.min.y - 0.001;
  const fmt = (n) => n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 });
  document.getElementById('dims').textContent =
    section.props.map((p) => `${p.label} ${fmt(values[p.key])} ${p.unit}`).join(' · ') +
    `  |  ${currentMesh.vertices.length} vrcholů, ${currentMesh.edges.length} hran, ${currentMesh.faces.length} ploch`;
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
  const sphere = model.geometry.boundingSphere;
  const dir = camera.position.clone().sub(controls.target).normalize();
  const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
}
document.getElementById('frame').addEventListener('click', frameModel);
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'f' && !(e.target instanceof HTMLInputElement)) frameModel();
});

// ---------- Levý panel: sekce ----------
function renderSectionList() {
  const ul = document.getElementById('section-list');
  ul.replaceChildren(
    ...sections.map((s) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.textContent = s.name;
      b.className = s.id === state.selected ? 'active' : '';
      b.onclick = () => { state.selected = s.id; renderSectionList(); renderProps(); rebuild(); };
      li.append(b);
      return li;
    }),
  );
}

// ---------- Pravý panel: vlastnosti (generované z definice sekce) ----------
function renderProps() {
  const section = currentSection();
  document.getElementById('props-title').textContent = `Vlastnosti: ${section.name}`;
  const box = document.getElementById('props');
  box.replaceChildren();
  for (const p of section.props) {
    const wrap = document.createElement('div');
    wrap.className = 'prop';
    wrap.innerHTML = `
      <label><span></span><span class="axis"></span></label>
      <div class="row">
        <input type="range" />
        <input type="number" />
      </div>`;
    wrap.querySelector('label span').textContent = `${p.label} (${p.unit})`;
    wrap.querySelector('.axis').textContent = `osa ${p.axis}`;
    const [range, num] = wrap.querySelectorAll('input');
    for (const el of [range, num]) Object.assign(el, { min: p.min, max: p.max, step: p.step });
    range.value = num.value = state.values[section.id][p.key];
    range.setAttribute('aria-label', p.label);
    num.setAttribute('aria-label', `${p.label}, přesná hodnota`);

    const apply = (v, from) => {
      v = Math.min(p.max, Math.max(p.min, Number(v)));
      if (!Number.isFinite(v)) return;
      state.values[section.id][p.key] = v;
      if (from !== range) range.value = v;
      if (from !== num) num.value = v;
      rebuild();
    };
    range.addEventListener('input', () => apply(range.value, range));
    num.addEventListener('input', () => { if (num.value !== '') apply(num.value, num); });
    num.addEventListener('change', () => apply(num.value === '' ? p.default : num.value, null));
    box.append(wrap);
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
    resetValues();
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
    const bytes = await ex.fn(currentMesh, name);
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
