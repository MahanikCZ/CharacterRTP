// Díly hlavy s obličejem pro editor: kůže (síť čtyřúhelníků), dočasné oční
// koule, dočasný podstavec busty a pomocné kolíky tkání (jen pro náhled).
import { Mesh } from '../mesh.js';
import { ellipsoid, cylinder, sphere } from '../primitives.js';
import { skullGeometry, skullParts } from '../bones/skull.js';

const MM = 0.001; // síť obličeje je v mm, editor v metrech
const cache = new Map(); // klíč nastavení → hotový obličej
let requester = null; // (key, G, opts) → spustí výpočet ve Workeru
const pending = new Set();

export function setFaceRequester(fn) { requester = fn; }
export function storeFace(key, face) {
  pending.delete(key);
  cache.set(key, face);
  if (cache.size > 8) cache.delete(cache.keys().next().value);
}
export const faceFailed = (key) => pending.delete(key);

/** Nastavení obličeje z knihovny → varianta lebky a volby tkání. */
export function faceSettings(lib) {
  const variant = { sex: lib.fcSex, age: Math.min(30, lib.fcAge), pop: lib.fcPop, indiv: {}, shape: {} };
  return { variant, opts: { sex: lib.fcSex, age: lib.fcAge, bmi: lib.fcBmi } };
}
const keyOf = (lib) => JSON.stringify([lib.fcSex, lib.fcAge, lib.fcPop, lib.fcBmi]);

/** Hotový obličej pro nastavení, nebo null (pak se spustí výpočet). */
export function faceFor(lib) {
  const key = keyOf(lib);
  if (cache.has(key)) return cache.get(key);
  if (requester && !pending.has(key)) {
    pending.add(key);
    const { variant, opts } = faceSettings(lib);
    const G = skullGeometry(variant);
    // Do Workeru jen data (bez funkcí a sítí Three.js).
    const strip = (p) => ({ pos: p.pos, idx: p.idx, grid: p.grid });
    requester(key, { cranium: strip(G.cranium), mandible: strip(G.mandible), inv: G.inv, k: G.k, lm: G.lm }, opts);
  }
  return null;
}

/**
 * Díly pro náhled a export.
 * view: 'skin' kůže, 'half' polovina kůže a pod ní lebka s kolíky, 'pegs' jen lebka s kolíky.
 */
export function faceParts(lib) {
  const face = faceFor(lib);
  const { variant } = faceSettings(lib);
  const skull = () => skullParts({ c: [0, 0, 0], s: MM, variant }).map((p) => { p.helper = true; return p; });
  if (!face) return { parts: skull(), face: null };

  const vertices = face.positions.map((p) => [p[0] * MM, p[1] * MM, p[2] * MM]);
  const head = new Mesh({ name: 'Hlava', vertices, faces: face.faces.map((f) => [...f]), smooth: true });
  head.groups = face.groups; // smyčky kolem očí a úst (pro pozdější mimiku)
  const eyes = face.eyes.map((e) => ellipsoid(`Oko_${e.side}_docasne`, e.center.map((v) => v * MM), [e.r * MM, e.r * MM, e.r * MM], 24));
  const parts = [head, ...eyes, bustBase(face)];

  if (lib.fcView !== 'skin') {
    // Kůže se v náhledu ukáže jen z pravé poloviny (nebo vůbec), exportuje se celá.
    head.viewMesh = lib.fcView === 'half'
      ? new Mesh({ name: 'Hlava_polovina', vertices, faces: head.faces.filter((f) => f.every((i) => vertices[i][0] <= 0.0005)), smooth: true })
      : null;
    for (const e of eyes) if (lib.fcView === 'pegs') e.viewMesh = null;
    parts.push(...skull());
    for (const p of face.pegs) {
      const a = p.base.map((v) => v * MM), b = p.tip.map((v) => v * MM);
      const peg = cylinder(`Kolik_${p.id}${p.side}`, a, b, 0.9 * MM);
      const tip = sphere(`Kolik_${p.id}${p.side}_konec`, b, 1.8 * MM);
      peg.helper = true; tip.helper = true;
      parts.push(peg, tip);
    }
  }
  return { parts, face };
}

/** Dočasný podstavec busty: oválná deska pod krkem (později ho nahradí tělo). */
function bustBase(face) {
  const k = face.neck, seg = 48, rx = 2.1 * k.a, rz = 1.45 * k.b, h = 30;
  const cz = k.zBot, top = k.yBot, bot = k.yBot - h;
  const vertices = [], faces = [];
  const ring = (y, s) => { for (let i = 0; i < seg; i++) { const t = (2 * Math.PI * i) / seg; vertices.push([s * rx * Math.sin(t) * MM, y * MM, (cz + s * rz * Math.cos(t)) * MM]); } };
  ring(top, 0.97); ring(top - 3, 1); ring(bot + 3, 1); ring(bot, 0.97);
  for (let r = 0; r < 3; r++) for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    faces.push([r * seg + i, (r + 1) * seg + i, (r + 1) * seg + j, r * seg + j]);
  }
  const ct = vertices.push([0, top * MM, cz * MM]) - 1, cb = vertices.push([0, bot * MM, cz * MM]) - 1;
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    faces.push([ct, i, j]);
    faces.push([cb, 3 * seg + j, 3 * seg + i]);
  }
  const m = new Mesh({ name: 'Podstavec_docasny', vertices, faces, smooth: true });
  return fixOrientation(m, [0, (top + bot) / 2 * MM, cz * MM]);
}

/** Otočí plochy tak, aby normály mířily od středu c (jednoduchá konvexní tělesa). */
function fixOrientation(m, c) {
  for (const f of m.faces) {
    const n = m.faceNormal(f), p = m.vertices[f[0]];
    if (n[0] * (p[0] - c[0]) + n[1] * (p[1] - c[1]) + n[2] * (p[2] - c[2]) < 0) f.reverse();
  }
  return m;
}

/** Kontrolní text pro pravý panel. */
export function faceInfo(face, lib) {
  if (!face) return 'Počítám obličej z lebky… (u nových nastavení to trvá pár sekund)';
  const who = lib.fcAge < 18 ? `dítě ${lib.fcAge} let` : lib.fcSex >= 0.5 ? `muž ${lib.fcAge} let` : `žena ${lib.fcAge} let`;
  const t = (id) => face.pegs.find((p) => p.id === id)?.t.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
  const quads = face.faces.filter((f) => f.length === 4).length;
  const neck = Math.PI * (face.neck.a + face.neck.b) / 10;
  return `${who}, BMI ${lib.fcBmi}. Tloušťka tkání: čelo ${t('frontal')} mm, kořen nosu ${t('nasion')} mm, ` +
    `horní ret ${t('labsup')} mm, brada ${t('pogonion')} mm, tvář ${t('supraM2')} mm, úhel čelisti ${t('gonion')} mm ` +
    `(${face.pegs.length} kolíků podle Stephan & Simpson 2008 a De Greef 2006). Obvod krku asi ${neck.toFixed(0)} cm. ` +
    `Síť: ${face.positions.length.toLocaleString('cs-CZ')} vrcholů, ${quads.toLocaleString('cs-CZ')} čtyřúhelníků, ` +
    'kruhy hran kolem očí (víčka) a úst, ústní vak a krk. Oční koule a podstavec jsou dočasné.';
}
