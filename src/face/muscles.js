// Svaly obličeje na lebce (manchesterská metoda forenzní rekonstrukce).
//
// Každý sval je trubice (eliptický průřez) vedená přes řídicí body. Body
// „na kosti“ se promítnou paprskem na povrch lebky a posunou se o polovinu
// tloušťky svalu ven. Body „v měkkých tkáních“ (koutek úst = modiolus, rty,
// kůže brady) se počítají z pravidel pro ústa a oči (featureRules).
// Ploché svaly (spánkový, čelní, kruhové svaly) jsou složené z více pruhů.
//
// Souřadnice v mm jako lebka: x doleva (+ = levá strana postavy), y nahoru,
// z dopředu.
import { raycastMesh } from './face.js';

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const norm = (v) => { const l = len(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Barvy skupin (jen pro náhled). */
export const MUSCLE_GROUPS = {
  zvykaci: { label: 'Žvýkací svaly', color: 0x9c2f2f },
  usta: { label: 'Svaly kolem úst', color: 0xc8463c },
  oci: { label: 'Svaly kolem očí a čela', color: 0xb85a4a },
  nos: { label: 'Svaly nosu', color: 0xd27060 },
};

/**
 * Definice svalů pro jednu stranu s (1 = levá, −1 = pravá). Každý bod:
 *   { b: [x,y,z], d: [směr ven] }  → na kosti
 *   { s: [x,y,z], n: [normála] }    → v měkkých tkáních
 * w = šířka, t = tloušťka (mm) v bodě; chybí-li, platí hodnota svalu.
 */
function defs(L, F, s) {
  const S = (k) => L[`${k}_${s > 0 ? 'L' : 'R'}`];
  const X = (p) => [s * Math.abs(p[0]), p[1], p[2]];
  const Mo = F.mouth, sz = F.size, inc = F.incisal;
  const eye = F.eyes.find((e) => e.s === s);
  const mw = Mo.halfW, my = Mo.y;
  const fwd = [0, 0, 1], lat = [s, 0, 0];
  const mix = (a, b, t) => norm(lerp3(a, b, t));
  // Měkké body úst: modiolus (uzel svalů vedle koutku), střed horního a dolního rtu.
  const lipZ = inc[2] + 9 * sz;
  const mod = { s: [s * (mw + 9 * sz), my - 1 * sz, lipZ - 9 * sz], n: mix(fwd, lat, 0.5) };
  const upLip = (k) => ({ s: [s * mw * k, my + 6 * sz, lipZ - 1 * sz + (1 - k) * 2 * sz], n: fwd });
  const loLip = (k) => ({ s: [s * mw * k, my - 7 * sz, lipZ - 3 * sz + (1 - k) * 2 * sz], n: fwd });
  const out = [];
  const M = (id, label, group, w, t, pts, opt = {}) => out.push({ id: `${id}_${s > 0 ? 'L' : 'R'}`, label, group, w, t, pts, ...opt });

  // --- Žvýkací svaly ---
  // Spánkový sval: vějíř z celé spánkové jámy na výběžek dolní čelisti (pod obloukem).
  const ft = S('frontotemporale'), eu = S('euryon'), cor = S('coronion'), zy = S('zygion');
  const tempLine = [
    ft, add(ft, [s * 10, 6, -25]), add(eu, [-s * 6, 6, 40]), add(eu, [-s * 4, -2, 15]), add(eu, [-s * 8, -12, -12]), add(eu, [-s * 14, -24, -30]),
  ];
  tempLine.forEach((p, i) => {
    // Pod obloukem: mezi obloukem a lebkou, pak na výběžek čelisti.
    const under = [s * (Math.abs(zy[0]) - 15 * sz), zy[1] + 4 * sz, lerp3(cor, zy, 0.35)[2] - (i - 2.5) * 2.5 * sz];
    const path = [0, 0.3, 0.6, 0.85].map((t) => ({ b: lerp3(p, add(under, [s * 6 * sz, 14 * sz, 0]), t), d: mix(lat, [0, 1, 0], 0.2 * (1 - t)) }));
    M(`temporalis${i}`, 'Spánkový sval', 'zvykaci', 20 * sz, 4 * sz, [
      ...path, { s: under, n: lat, w: 11 * sz, t: 7 * sz }, { s: add(cor, [s * 3, 2, 0]), n: lat, w: 8 * sz },
    ]);
  });
  // Žvýkač: z dolního okraje lícního oblouku na úhel a ramus čelisti.
  const go = S('gonion');
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const top = add(lerp3(zy, add(zy, [-s * 4, -2, 24]), t), [0, -7 * sz, 0]);
    const bot = lerp3(add(go, [0, 5, 3]), add(go, [-s * 5, 6, 28]), t);
    M(`masseter${i}`, 'Žvýkač', 'zvykaci', 19 * sz, 8 * sz, [0, 0.33, 0.66, 1].map((k) => ({ b: lerp3(top, bot, k), d: mix(lat, [0, -1, 0], 0.25 * k) })));
  }
  // Tvářový sval (buccinator): od stoliček horní a dolní čelisti dopředu do koutku.
  M('buccinator', 'Tvářový sval', 'usta', 16 * sz, 3 * sz, [
    { b: [s * 38 * sz, inc[1] + 6 * sz, inc[2] - 38 * sz], d: lat },
    { b: [s * 36 * sz, my - 2 * sz, inc[2] - 24 * sz], d: mix(lat, fwd, 0.3) },
    mod,
  ]);

  // --- Svaly kolem úst ---
  const malar = [s * (Math.abs(zy[0]) - 12 * sz), S('orbitale')[1] - 14 * sz, S('orbitale')[2] - 22 * sz];
  M('zygomaticus_major', 'Velký lícní sval', 'usta', 8 * sz, 4 * sz, [
    { b: malar, d: mix(lat, fwd, 0.5) }, { b: lerp3(malar, mod.s, 0.45), d: mix(lat, fwd, 0.7) }, mod,
  ]);
  M('zygomaticus_minor', 'Malý lícní sval', 'usta', 5 * sz, 2.5 * sz, [
    { b: add(malar, [-s * 9 * sz, 6 * sz, 12 * sz]), d: mix(lat, fwd, 0.7) }, upLip(0.55),
  ]);
  const orb = S('orbitale');
  M('levator_labii', 'Zdvihač horního rtu', 'usta', 11 * sz, 3 * sz, [
    { b: add(orb, [-s * 10 * sz, -5 * sz, 4 * sz]), d: fwd }, { b: add(orb, [-s * 14 * sz, -20 * sz, 6 * sz]), d: fwd }, upLip(0.3),
  ]);
  M('levator_anguli', 'Zdvihač koutku', 'usta', 7 * sz, 3 * sz, [
    { b: [s * 22 * sz, orb[1] - 22 * sz, inc[2] - 6 * sz], d: mix(fwd, lat, 0.3) }, mod,
  ]);
  M('risorius', 'Smějový sval', 'usta', 6 * sz, 2 * sz, [
    { s: [s * (Math.abs(go[0]) + 8 * sz), my - 4 * sz, lerp3(go, zy, 0.5)[2] + 4 * sz], n: lat }, mod,
  ]);
  const ment = L.menton;
  M('depressor_anguli', 'Stlačovač koutku', 'usta', 12 * sz, 3 * sz, [
    { b: [s * 34 * sz, ment[1] + 6 * sz, ment[2] - 18 * sz], d: mix(fwd, [0, -1, 0], 0.3) }, { b: [s * (mw + 6 * sz), my - 16 * sz, lipZ - 12 * sz], d: fwd }, mod,
  ]);
  M('depressor_labii', 'Stlačovač dolního rtu', 'usta', 11 * sz, 2.5 * sz, [
    { b: [s * 20 * sz, ment[1] + 12 * sz, ment[2] - 4 * sz], d: fwd }, loLip(0.35),
  ]);
  M('mentalis', 'Bradový sval', 'usta', 7 * sz, 4 * sz, [
    { b: [s * 5 * sz, L.infradentale[1] - 8 * sz, 0], d: fwd }, { b: [s * 6 * sz, L.pogonion[1] + 2 * sz, 0], d: fwd },
  ]);
  // Kruhový sval ústní: prstenec kolem úst (každá strana polovina).
  const ring = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI, c = Math.cos(a), sn = Math.sin(a);
    const x = s * (mw + 3 * sz) * c, y = my + (sn > 0 ? 10 : 11) * sz * sn;
    ring.push({ s: [x, y, lipZ - 3 * sz - c * c * 7 * sz], n: mix(fwd, lat, 0.6 * c) });
  }
  M('orbicularis_oris', 'Kruhový sval ústní', 'usta', 9 * sz, 5 * sz, ring.reverse(), { soft: true });

  // --- Oči a čelo ---
  // Kruhový sval oční: prstenec přes okraj očnice.
  const E = eye.E, oRing = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * 2 * Math.PI;
    const p = [E[0] + 22 * sz * Math.cos(a), E[1] + 18 * sz * Math.sin(a), E[2]];
    oRing.push({ b: p, d: mix(fwd, [Math.cos(a), Math.sin(a), 0], 0.35) });
  }
  M('orbicularis_oculi', 'Kruhový sval oční', 'oci', 12 * sz, 2.5 * sz, oRing, { closed: true });
  // Čelní sval: pruhy od vlasové hranice k obočí.
  for (let i = 0; i < 3; i++) {
    const x = s * (8 + i * 14) * sz, top = L.glabella[1] + 52 * sz, bot = S('supraorbitale')[1] + 2 * sz;
    M(`frontalis${i}`, 'Čelní sval', 'oci', 16 * sz, 2 * sz, [0, 0.25, 0.5, 0.75, 1].map((k) => ({ b: [x, top + (bot - top) * k, 0], d: mix(fwd, [0, 1, 0], 0.7 * (1 - k)) })));
  }
  M('corrugator', 'Svraštělec obočí', 'oci', 5 * sz, 3 * sz, [
    { b: add(L.glabella, [s * 6 * sz, -3 * sz, 0]), d: fwd }, { b: add(S('supraorbitale'), [s * 6 * sz, 4 * sz, 0]), d: fwd },
  ]);
  M('procerus', 'Hrdý sval', 'nos', 6 * sz, 2 * sz, [
    { b: add(L.rhinion, [s * 4 * sz, 2 * sz, 0]), d: fwd }, { b: add(L.glabella, [s * 4 * sz, 4 * sz, 0]), d: fwd },
  ]);
  M('levator_alae', 'Zdvihač křídla nosu a rtu', 'nos', 5 * sz, 2 * sz, [
    { b: add(S('dacryon'), [s * 2 * sz, -4 * sz, 4 * sz]), d: mix(fwd, lat, 0.4) },
    { b: add(S('alare'), [s * 4 * sz, 2 * sz, 0]), d: mix(fwd, lat, 0.5) },
    upLip(0.15),
  ]);
  return out;
}

/** Promítnutí bodu na kost: paprsek zvenku podél −d. */
function onBone(G, p, d) {
  const parts = [G.cranium, G.mandible];
  // z = 0 znamená „doplň podle kosti“: hledáme zepředu
  const o = add(p, d, 150);
  const hit = raycastMesh(parts, o, d.map((v) => -v));
  if (!hit) return null;
  let n = hit.n;
  if (dot(n, d) < 0) n = n.map((v) => -v);
  return { p: add(o, d, -hit.t), n };
}

/** Body pro zadané z = 0 (doplnit podle kosti) dopočítá paprskem zepředu. */
function resolvePoint(G, q) {
  if (q.s) return { p: q.s, n: norm(q.n) };
  const d = norm(q.d);
  let g = q.b;
  // z = 0: hloubku neznáme, paprsek vede bodem (x, y) uvnitř lebky ve směru d.
  if (g[2] === 0) g = [g[0], g[1], 20];
  const h = onBone(G, g, d);
  return h ?? { p: g, n: d };
}

/** Catmull-Rom přes body (u uzavřených dokola). */
function spline(P, k, closed) {
  const n = P.length, out = [];
  const at = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) for (let j = 0; j < k; j++) {
    const t = j / k, p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const t2 = t * t, t3 = t2 * t;
    out.push([0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
  }
  if (!closed) out.push(P[n - 1]);
  return out;
}

/**
 * Postaví svaly na lebce. Vrací seznam { id, label, group, positions, faces }.
 * G: geometrie lebky (skullGeometry), F: pravidla obličeje (featureRules).
 */
export function buildMuscles(G, F, { ring = 10, perSeg = 8 } = {}) {
  const res = [];
  for (const s of [1, -1]) for (const m of defs(G.lm, F, s)) {
    const pts = m.pts.map((q) => {
      const r = resolvePoint(G, q), t = q.t ?? m.t, w = q.w ?? m.w;
      // Na kosti: střed svalu o polovinu tloušťky nad kostí.
      return { c: q.s ? r.p : add(r.p, r.n, t / 2 + 0.3), n: r.n, t, w };
    });
    const closed = !!m.closed;
    const C = spline(pts.map((p) => p.c), perSeg, closed);
    const Nn = spline(pts.map((p) => p.n), perSeg, closed).map(norm);
    const Wt = spline(pts.map((p) => [p.w, p.t, 0]), perSeg, closed);
    const positions = [], faces = [], K = C.length;
    for (let i = 0; i < K; i++) {
      const T = norm(sub(C[closed ? (i + 1) % K : Math.min(K - 1, i + 1)], C[closed ? (i - 1 + K) % K : Math.max(0, i - 1)]));
      let N = Nn[i];
      N = norm(add(N, T, -dot(N, T)));
      const B = cross(T, N);
      // Konce svalu se zužují (šlacha).
      const u = i / (K - 1), taper = closed ? 1 : 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, u)) ) ** 0.5;
      const w = (Wt[i][0] / 2) * taper, t = (Wt[i][1] / 2) * (closed ? 1 : 0.6 + 0.4 * taper);
      for (let j = 0; j < ring; j++) {
        const a = (j / ring) * 2 * Math.PI;
        positions.push(add(add(C[i], B, w * Math.cos(a)), N, t * Math.sin(a)));
      }
    }
    const rows = closed ? K : K - 1;
    for (let i = 0; i < rows; i++) for (let j = 0; j < ring; j++) {
      const a = i * ring + j, b = i * ring + ((j + 1) % ring), c = ((i + 1) % K) * ring + ((j + 1) % ring), d = ((i + 1) % K) * ring + j;
      faces.push([a, b, c, d]);
    }
    if (!closed) { // víčka na koncích
      const cap = (i0, rev) => { const ci = positions.length; positions.push(C[i0 / ring === 0 ? 0 : K - 1]); for (let j = 0; j < ring; j++) { const a = i0 + j, b = i0 + ((j + 1) % ring); faces.push(rev ? [ci, b, a] : [ci, a, b]); } };
      cap(0, false); cap((K - 1) * ring, true);
    }
    res.push({ id: m.id, label: m.label, group: m.group, positions, faces });
  }
  return res;
}
