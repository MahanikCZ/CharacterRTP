import * as THREE from 'three';
import { Mesh } from './mesh.js';
import { sectionAt, radiusAt, tMax } from './loft.js';
import { remesh } from './remesh.js';
import { vertebraBounds } from './bones/vertebra.js';

// Základní tělesa, ze kterých se skládá postava. Všechny rozměry v metrech.
// Každé těleso má kromě sítě i matematický popis (mesh.shape), ze kterého
// retopologie počítá vzdálenostní pole (viz sdf.js).
const V = (p) => (p instanceof THREE.Vector3 ? p : new THREE.Vector3(...p));
const arr = (v) => [v.x, v.y, v.z];

/**
 * Kvádr se středem `center`, osami `axes` (3 jednotkové vektory, pravotočivé)
 * a polovičními rozměry `half` podél těchto os.
 */
export function box(name, center, half, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
  const c = V(center), [u, v, w] = axes.map(V);
  const vertices = [];
  for (let i = 0; i < 8; i++) {
    const p = c.clone()
      .addScaledVector(u, i & 1 ? half[0] : -half[0])
      .addScaledVector(v, i & 2 ? half[1] : -half[1])
      .addScaledVector(w, i & 4 ? half[2] : -half[2]);
    vertices.push(arr(p));
  }
  const faces = [[5, 1, 3, 7], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [1, 0, 2, 3]];
  const m = new Mesh({ name, vertices, faces });
  m.shape = { t: 'box', c: arr(c), ax: [u, v, w].map(arr), h: [...half] };
  return m;
}

/** Elipsoid (koule s různými poloměry v osách X, Y, Z). */
export function ellipsoid(name, center, radii, segments = 24) {
  const [cx, cy, cz] = arr(V(center)), [rx, ry, rz] = radii;
  const rings = Math.max(4, segments / 2);
  const vertices = [[cx, cy + ry, cz]];
  for (let i = 1; i < rings; i++) {
    const phi = (Math.PI * i) / rings;
    for (let j = 0; j < segments; j++) {
      const th = (2 * Math.PI * j) / segments;
      vertices.push([cx + rx * Math.sin(phi) * Math.cos(th), cy + ry * Math.cos(phi), cz - rz * Math.sin(phi) * Math.sin(th)]);
    }
  }
  const bottom = vertices.length;
  vertices.push([cx, cy - ry, cz]);
  const at = (ring, seg) => 1 + (ring - 1) * segments + (seg % segments);
  const faces = [];
  for (let j = 0; j < segments; j++) {
    faces.push([0, at(1, j), at(1, j + 1)]);
    for (let i = 1; i < rings - 1; i++) faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    faces.push([at(rings - 1, j), bottom, at(rings - 1, j + 1)]);
  }
  const m = new Mesh({ name, vertices, faces, smooth: true });
  m.shape = { t: 'ell', c: [cx, cy, cz], r: [rx, ry, rz] };
  return m;
}

/** Koule. Malé koule mají méně ploch, aby model nebyl zbytečně těžký. */
export function sphere(name, center, r) {
  return ellipsoid(name, center, [r, r, r], r > 0.03 ? 24 : r > 0.012 ? 16 : 12);
}

/** Válec mezi body a a b s poloměrem r (boky hladké, podstavy ploché). */
export function cylinder(name, a, b, r) {
  const A = V(a), B = V(b);
  const d = B.clone().sub(A).normalize();
  // Dva kolmé vektory k ose válce (e1 × e2 = d).
  const helper = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const e1 = new THREE.Vector3().crossVectors(helper, d).normalize();
  const e2 = new THREE.Vector3().crossVectors(d, e1);
  const seg = r > 0.02 ? 20 : r > 0.008 ? 14 : 10;
  const ring = (P) => Array.from({ length: seg }, (_, j) => {
    const t = (2 * Math.PI * j) / seg;
    return arr(P.clone().addScaledVector(e1, r * Math.cos(t)).addScaledVector(e2, r * Math.sin(t)));
  });
  const ra = ring(A), rb = ring(B);
  // Boky: 0..seg-1 dole, seg..2seg-1 nahoře. Podstavy mají vlastní kopie vrcholů,
  // aby zůstaly ploché, zatímco boky jsou hladké.
  const vertices = [...ra, ...rb, ...ra, ...rb, arr(A), arr(B)];
  const ca = 4 * seg, cb = 4 * seg + 1;
  const faces = [];
  for (let j = 0; j < seg; j++) {
    const k = (j + 1) % seg;
    faces.push([j, k, seg + k, seg + j]);
    faces.push([ca, 2 * seg + k, 2 * seg + j]);
    faces.push([cb, 3 * seg + j, 3 * seg + k]);
  }
  const m = new Mesh({ name, vertices, faces, smooth: true });
  m.shape = { t: 'cyl', a: arr(A), b: arr(B), r };
  return m;
}

/**
 * Organická kost z průřezů (loft, viz loft.js) mezi body a (horní konec)
 * a b (t = 1, dolní kloub). side = +1 levá / -1 pravá noha (kvůli tomu,
 * kde je vnitřní strana). thick násobí šířku a hloubku kosti.
 */
export function loftBone(name, a, b, side, stations, thick = 1) {
  const A = V(a), B = V(b);
  const L = A.distanceTo(B);
  const axis = B.clone().sub(A).normalize();
  // Rámec průřezu: lat = ven od těla, ant = dopředu (kolmé na osu).
  const ant = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
  const lat = new THREE.Vector3(side, 0, 0).addScaledVector(axis, -axis.x * side).normalize();
  const k = L * thick;
  const seg = 40;
  const T = tMax(stations);
  const ts = [];
  for (let t = 0; t < T; t += 0.01) ts.push(t);
  ts.push(T);

  const point = (t, phi) => {
    const s = sectionAt(stations, t);
    const r = radiusAt(s, phi) * k;
    return A.clone().addScaledVector(axis, t * L)
      .addScaledVector(lat, r * Math.cos(phi) - s.cx * k)
      .addScaledVector(ant, r * Math.sin(phi) + s.cz * k);
  };
  const center = (t) => {
    const s = sectionAt(stations, t);
    return A.clone().addScaledVector(axis, t * L).addScaledVector(lat, -s.cx * k).addScaledVector(ant, s.cz * k);
  };

  const vertices = [];
  for (const t of ts) for (let j = 0; j < seg; j++) vertices.push(arr(point(t, (2 * Math.PI * j) / seg)));
  const nr = ts.length;
  // Podstavy mají vlastní kopie okrajových vrcholů (ostrá hrana, hladký bok).
  const top0 = vertices.length; vertices.push(...vertices.slice(0, seg));
  const bot0 = vertices.length; vertices.push(...vertices.slice((nr - 1) * seg, nr * seg));
  const cTop = vertices.length; vertices.push(arr(center(0)));
  const cBot = vertices.length; vertices.push(arr(center(T)));

  // Směr obíhání ploch tak, aby normály mířily ven (levá a pravá noha jsou zrcadlové).
  const flip = new THREE.Vector3().crossVectors(lat, ant).dot(axis) < 0;
  const faces = [];
  const add = (f) => faces.push(flip ? f.reverse() : f);
  for (let i = 0; i < nr - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      add([i * seg + j, i * seg + j1, (i + 1) * seg + j1, (i + 1) * seg + j]);
    }
  }
  for (let j = 0; j < seg; j++) {
    const j1 = (j + 1) % seg;
    add([cTop, top0 + j1, top0 + j]);
    add([cBot, bot0 + j, bot0 + j1]);
  }
  const m = new Mesh({ name, vertices, faces, smooth: true });
  const min = [0, 1, 2].map((i) => Math.min(...vertices.map((v) => v[i])));
  const max = [0, 1, 2].map((i) => Math.max(...vertices.map((v) => v[i])));
  m.shape = { t: 'loft', st: stations, a: arr(A), ax: arr(axis), lat: arr(lat), ant: arr(ant), L, sc: k, min, max };
  return m;
}

/** Obrysy průřezů loftu v místech t (pro kontrolu v knihovně). Vrací body úseček. */
export function loftRings(shape, ts, seg = 64) {
  const pts = [];
  const at = (t, phi) => {
    const s = sectionAt(shape.st, t);
    const r = radiusAt(s, phi) * shape.sc;
    const x = r * Math.cos(phi) - s.cx * shape.sc, z = r * Math.sin(phi) + s.cz * shape.sc;
    return [0, 1, 2].map((i) => shape.a[i] + shape.ax[i] * t * shape.L + shape.lat[i] * x + shape.ant[i] * z);
  };
  for (const t of ts) {
    for (let j = 0; j < seg; j++) pts.push(...at(t, (2 * Math.PI * j) / seg), ...at(t, (2 * Math.PI * (j + 1)) / seg));
  }
  return pts;
}

/**
 * Část popsaná jen vzdálenostním polem v milimetrech (obratel, ploténka,
 * kost křížová). Síť pro náhled vznikne převodem pole na povrch (stejně jako
 * při retopologii) v jemném rozlišení. Tvar v milimetrech nezávisí na výšce
 * postavy, takže se síť počítá jen jednou a pak se jen posouvá a zvětšuje.
 *
 * @param type 'vert' | 'disc' | 'sacrum'
 * @param center střed v metrech, mm2m kolik metrů je 1 mm tvaru (měřítko postavy)
 * @param params parametry tvaru v mm
 * @param box obálka v mm { min, max } (místní souřadnice)
 * @param rot náklon dopředu kolem osy X v radiánech (prohnutí páteře), nebo natočení
 *   { ex, ey, ez }: místní osy X, Y, Z ve světě (jednotkové, navzájem kolmé)
 */
const sdfCache = new Map();
let requestFine = null; // funkce, která spočítá jemnou síť na pozadí (nastaví main.js)
const requested = new Set();

/** Nastaví výpočet jemných sítí na pozadí: fn(key, shape, cell). */
export function setFineMeshRequester(fn) { requestFine = fn; }
/** Uloží jemnou síť spočtenou na pozadí. */
export function storeFineMesh(key, data) { sdfCache.set(key, { ...data, fine: true }); }

export function sdfPart(name, type, center, mm2m, params, box, rot = 0) {
  const key = type + JSON.stringify(params);
  let local = sdfCache.get(key);
  if (!local) {
    const shape = { t: type, c: [0, 0, 0], s: 1, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: params, min: box.min, max: box.max };
    const fineCell = { disc: 1.5, femur: 2.0, pelvis: 2.5, fibula: 1.6, meniscus: 0.8, scapula: 1.6, humerus: 1.8, sternum: 1.4, ulna: 1.4, radius: 1.4, carpus: 1.2, tarsus: 1.6 }[type] ?? 1.4;
    if (requestFine) {
      // Hned hrubá síť (rychlá), jemná se dopočítá na pozadí a náhled se pak obnoví.
      local = remesh([shape], { cell: fineCell * 2.5, blend: 0, smooth: 1 });
      if (!requested.has(key)) { requested.add(key); requestFine(key, shape, fineCell); }
    } else {
      local = remesh([shape], { cell: fineCell, blend: 0, smooth: 2 });
    }
    sdfCache.set(key, local);
  }
  const c = arr(V(center));
  // Místní → svět. Číslo = náklon dopředu kolem osy X (osa Y se sklání k +Z).
  const ax = typeof rot === 'number'
    ? { ex: [1, 0, 0], ey: [0, Math.cos(rot), Math.sin(rot)], ez: [0, -Math.sin(rot), Math.cos(rot)] } : rot;
  const R = [...ax.ex, ...ax.ey, ...ax.ez];
  const toWorld = (x, y, z) => [x * R[0] + y * R[3] + z * R[6], x * R[1] + y * R[4] + z * R[7], x * R[2] + y * R[5] + z * R[8]];
  const vertices = [], normals = [], faces = [];
  for (let i = 0; i < local.positions.length; i += 3) {
    const [x, y, z] = toWorld(local.positions[i] * mm2m, local.positions[i + 1] * mm2m, local.positions[i + 2] * mm2m);
    vertices.push([c[0] + x, c[1] + y, c[2] + z]);
    normals.push(toWorld(local.normals[i], local.normals[i + 1], local.normals[i + 2]));
  }
  for (let i = 0; i < local.quads.length; i += 4) faces.push([local.quads[i], local.quads[i + 1], local.quads[i + 2], local.quads[i + 3]]);
  const m = new Mesh({ name, vertices, faces, smooth: true, normals });
  // Obálka ve světě: rohy místní obálky po natočení.
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const bx of [box.min[0], box.max[0]]) for (const by of [box.min[1], box.max[1]]) for (const bz of [box.min[2], box.max[2]]) {
    const w = toWorld(bx * mm2m, by * mm2m, bz * mm2m);
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], c[i] + w[i]); max[i] = Math.max(max[i], c[i] + w[i]); }
  }
  m.shape = { t: type, c, s: mm2m, R, rot: typeof rot === 'number' ? rot : 0, p: params, min, max };
  return m;
}
export { vertebraBounds };

/**
 * Trubka podél hladké křivky (žebra, chrupavky, klíční kost).
 * ctrl = řídicí body ve světě (m), radii = poloměry v řídicích bodech (m).
 * Křivka je Catmull-Rom spline přes řídicí body, vzorkuje se asi po `step` m.
 * Síť se staví přímo (kruhové průřezy, zaoblené konce), pro retopologii
 * a export se tvar popíše jako řetěz kuželů (mesh.shape, typ 'tube').
 */
export function tube(name, ctrl, radii, { step = 0.006, seg = 12 } = {}) {
  // Vzorky křivky a poloměrů.
  const pts = [], rs = [];
  const n = ctrl.length;
  const get = (i) => ctrl[Math.max(0, Math.min(n - 1, i))];
  const cr = (a, b, c, d, t) => {
    const t2 = t * t, t3 = t2 * t;
    return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (-a[k] + c[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t3));
  };
  for (let i = 0; i < n - 1; i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
    const len = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
    const m = Math.max(2, Math.ceil(len / step));
    for (let j = 0; j < m; j++) {
      const t = j / m;
      pts.push(cr(a, b, c, d, t));
      rs.push(radii[i] + (radii[i + 1] - radii[i]) * t);
    }
  }
  pts.push([...ctrl[n - 1]]); rs.push(radii[n - 1]);
  // Rámce podél křivky (paralelní přenos, aby se průřezy nekroutily).
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const T = pts.map((p, i) => norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])));
  let N = norm(cross(T[0], Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const frames = [];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) { N = norm(sub(N, T[i].map((v) => v * dot(N, T[i])))); }
    frames.push([N, cross(T[i], N)]);
  }
  const vertices = [], normals = [], faces = [];
  const ring = (c, [nv, bv], r, axisShift = [0, 0, 0], shrink = 1) => {
    const start = vertices.length;
    for (let j = 0; j < seg; j++) {
      const a = (2 * Math.PI * j) / seg;
      const dir = [0, 1, 2].map((k) => nv[k] * Math.cos(a) * shrink + bv[k] * Math.sin(a) * shrink + axisShift[k]);
      vertices.push([0, 1, 2].map((k) => c[k] + dir[k] * r));
      normals.push(norm(dir));
    }
    return start;
  };
  const rings = [];
  // Zaoblený začátek (polokoule ze 3 prstenců).
  const capRings = (idx, sign) => {
    const out = [];
    for (const ang of [70, 45, 20]) {
      const a = (ang * Math.PI) / 180;
      out.push(ring(pts[idx], frames[idx], rs[idx], T[idx].map((v) => v * Math.sin(a) * sign / Math.cos(a) * Math.cos(a)), Math.cos(a)));
    }
    return out;
  };
  const c0 = capRings(0, -1);
  const tip0 = vertices.length; vertices.push(pts[0].map((v, k) => v - T[0][k] * rs[0])); normals.push(T[0].map((v) => -v));
  for (let i = 0; i < pts.length; i++) rings.push(ring(pts[i], frames[i], rs[i]));
  const last = pts.length - 1;
  const c1 = capRings(last, 1).reverse();
  const tip1 = vertices.length; vertices.push(pts[last].map((v, k) => v + T[last][k] * rs[last])); normals.push(T[last]);
  const all = [...c0, ...rings, ...c1];
  const quad = (a, b) => { for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; faces.push([a + j, a + j1, b + j1, b + j]); } };
  for (let i = 0; i < all.length - 1; i++) quad(all[i], all[i + 1]);
  // Špičky: trojúhelníky jako čtyřúhelníky se zdvojeným vrcholem by vadily, použijeme trojúhelníky.
  for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; faces.push([tip0, c0[0] + j1, c0[0] + j]); }
  for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; faces.push([tip1, c1[c1.length - 1] + j, c1[c1.length - 1] + j1]); }
  const m = new Mesh({ name, vertices, faces, smooth: true, normals });
  const flat = pts.flat();
  const rmax = Math.max(...rs);
  m.shape = {
    t: 'tube', p: flat, r: rs,
    min: [0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k])) - rmax),
    max: [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])) + rmax),
  };
  return m;
}
