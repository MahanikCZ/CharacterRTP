// Tělo z MakeHumanu (data MPFB2, licence CC0), míchání tvarů jako v MakeHumanu
// a v modelu Anny: každý tvarový cíl má váhu = součin vah pohlaví, věku,
// svalů, váhy (a u prsou velikosti košíčku a pevnosti).
// Data připravuje tools/body/build_body_asset.py (src/assets/mh_body.bin).
//
// Kostra je ve stylu Mixamo (mixamorig:Hips…), takže v Godotu jdou použít
// hotové animace. Klouby se počítají jako průměry skupin vrcholů.

let D = null;

export function setBodyData(buffer) {
  const dv = new DataView(buffer);
  const hl = dv.getUint32(0, true);
  const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, hl)));
  const base = 4 + hl;
  const T = { float32: Float32Array, uint32: Uint32Array, int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array };
  const get = (n) => { const h = hdr[n]; return new T[h.dtype](buffer, base + h.off, h.len); };
  D = {
    hdr, V: hdr.meta.vertices, bones: hdr.meta.bones,
    base: get('base'), quads: get('quads'),
    neck: hdr.meta.neck, headTop: hdr.meta.headTop, eyes: hdr.meta.eyes,
    tIdx: get('t_idx'), tVal: get('t_val'), tStart: get('t_start'), tScale: hdr.t_val.scale,
    skinIndex: get('skin_index'), skinWeight: get('skin_weight'),
    uv: get('uv'), quadUV: get('quad_uv'),
  };
  D.tByName = new Map(hdr.t_start.names.map((n, i) => [n, i]));
  D.boneIndex = new Map(D.bones.map((b, i) => [b.name, i]));
  return D;
}
export const bodyReady = () => D !== null;
export const bodyData = () => D;

function interp(v, anchors, names) {
  const w = Object.fromEntries(names.map((n) => [n, 0]));
  const x = Math.min(Math.max(v, anchors[0]), anchors[anchors.length - 1]);
  for (let i = 0; i < anchors.length - 1; i++) {
    if (x >= anchors[i] && x <= anchors[i + 1]) {
      const t = (x - anchors[i]) / (anchors[i + 1] - anchors[i]);
      w[names[i]] += 1 - t; w[names[i + 1]] += t; break;
    }
  }
  return w;
}
/** Věk v letech → hodnota MakeHumanu (1 rok 0, 11 let 0,1875, 25 let 0,5, 90 let 1). */
function ageValue(y) {
  const pts = [[1, 0], [11, 0.1875], [25, 0.5], [90, 1]];
  if (y <= 1) return 0;
  for (let i = 0; i < 3; i++) { const [a0, v0] = pts[i], [a1, v1] = pts[i + 1]; if (y <= a1) return v0 + ((v1 - v0) * (y - a0)) / (a1 - a0); }
  return 1;
}

/**
 * Síť těla v mm (MakeHuman: osa Y nahoru, postava se dívá k +Z).
 * o: { gender 0–1, age v letech, muscle 0–1, weight 0–1 (do 1,4 obezita), race: {african, asian, caucasian},
 *      cup 0–1, firmness 0–1, breast: { 'breast-dist': −1…1, 'breast-point', 'breast-trans', 'breast-volume-vert' } }
 */
export function bodyMesh(o = {}) {
  const gender = o.gender ?? 1, P = Float64Array.from(D.base);
  const race = o.race ?? { caucasian: 1 };
  const rs = Object.values(race).reduce((a, b) => a + b, 0) || 1;
  const wg = { female: 1 - gender, male: gender };
  const wa = interp(ageValue(o.age ?? 25), [0, 0.1875, 0.5, 1], ['baby', 'child', 'young', 'old']);
  const muscle = o.muscle ?? 0.5, weight = o.weight ?? 0.5;
  const wm = interp(muscle, [0, 0.5, 1], ['minmuscle', 'averagemuscle', 'maxmuscle']);
  if (muscle > 1) wm.maxmuscle = 1 + 2 * (muscle - 1);
  const ww = interp(weight, [0, 0.5, 1], ['minweight', 'averageweight', 'maxweight']);
  if (weight > 1) ww.maxweight = 1 + 2 * (weight - 1);
  // velikost košíčku: 0–1 jako MakeHuman, mimo rozsah se tvar prodlouží (extrapolace)
  const cup = o.cup ?? 0.5, wc = interp(cup, [0, 0.5, 1], ['mincup', 'averagecup', 'maxcup']);
  if (cup > 1) wc.maxcup = 1 + 2 * (cup - 1);
  if (cup < 0) wc.mincup = 1 - 2 * cup;
  const wf = interp(o.firmness ?? 0.5, [0, 0.5, 1], ['minfirmness', 'averagefirmness', 'maxfirmness']);
  const add = (name, w) => {
    if (Math.abs(w) < 1e-6) return;
    const t = D.tByName.get(name); if (t === undefined) return;
    const s = w * D.tScale;
    for (let j = D.tStart[t]; j < D.tStart[t + 1]; j++) {
      const v = 3 * D.tIdx[j];
      P[v] += s * D.tVal[3 * j]; P[v + 1] += s * D.tVal[3 * j + 1]; P[v + 2] += s * D.tVal[3 * j + 2];
    }
  };
  for (const [g, a1] of Object.entries(wg)) for (const [a, a2] of Object.entries(wa)) {
    if (a1 * a2 < 1e-6) continue;
    for (const [r, a3] of Object.entries(race)) add(`${r}-${g}-${a}`, a1 * a2 * a3 / rs);
    for (const [m, a3] of Object.entries(wm)) for (const [w, a4] of Object.entries(ww)) {
      const b = a1 * a2 * a3 * a4;
      if (b < 1e-6) continue;
      add(`universal-${g}-${a}-${m}-${w}`, b);
      if (g === 'female') for (const [c, a5] of Object.entries(wc)) for (const [f, a6] of Object.entries(wf)) add(`b:female-${a}-${m}-${w}-${c}-${f}`, b * a5 * a6);
    }
  }
  // místní úpravy prsou (jen u žen, plynule s pohlavím)
  for (const [k, v] of Object.entries(o.breast ?? {})) {
    if (!v) continue;
    const pair = { 'breast-dist': ['decr', 'incr'], 'breast-point': ['decr', 'incr'], 'breast-trans': ['down', 'up'], 'breast-volume-vert': ['down', 'up'], 'nipple-point': ['decr', 'incr'] }[k];
    if (pair) add(`b:${k}-${v > 0 ? pair[1] : pair[0]}`, Math.abs(v) * (1 - gender));
  }
  // místní tvary trupu (zadek, boky, pas, břicho): hodnota −1…1, záporná = první tvar dvojice
  for (const [k, v] of Object.entries(o.local ?? {})) {
    if (!v) continue;
    const pair = LOCAL_PAIRS[k];
    if (pair) add(`l:${k}-${v > 0 ? pair[1] : pair[0]}`, Math.abs(v));
  }
  return P;
}
const LOCAL_PAIRS = {
  'buttocks-volume': ['decr', 'incr'], 'hip-scale-horiz': ['decr', 'incr'], 'hip-scale-depth': ['decr', 'incr'],
  'hip-scale-vert': ['decr', 'incr'], 'hip-waist': ['down', 'up'], 'stomach-pregnant': ['decr', 'incr'], 'stomach-tone': ['decr', 'incr'],
};

/** Klouby: hlava a konec každé kosti jako průměr skupiny vrcholů. */
export function joints(P) {
  const mean = (ids) => { const m = [0, 0, 0]; for (const i of ids) for (let k = 0; k < 3; k++) m[k] += P[3 * i + k]; return m.map((v) => v / ids.length); };
  return D.bones.map((b) => ({ name: b.name, parent: b.parent, head: mean(b.head), tail: mean(b.tail) }));
}

// ---------- Napasování délek kostí ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);

/**
 * Změní délky kostí (natažení podél osy kosti, tloušťka zůstane) a posune
 * potomky. scales: { boneName: násobek délky }, uniform: { boneName: násobek celé
 * velikosti (ruka, chodidlo) }. Vrcholy se přepočtou váženě podle vah kůže.
 * Vrací { P: nová síť, J: nové klouby }.
 */
export function retarget(P, J, scales = {}, uniform = {}) {
  const n = J.length;
  // nová poloha hlavy každé kosti: hlava rodiče + (stará odchylka od hlavy rodiče) přetransformovaná rodičem
  const xf = new Array(n); // { h (stará hlava), h2 (nová), a (osa), s, u }
  for (let i = 0; i < n; i++) {
    const b = J[i], d = sub(b.tail, b.head), L = norm(d) || 1, a = mul(d, 1 / L);
    const s = scales[b.name] ?? 1, u = uniform[b.name] ?? 1;
    let h2 = b.head;
    if (b.parent >= 0) h2 = applyBone(xf[b.parent], b.head);
    xf[i] = { h: b.head, h2, a, s, u };
  }
  const out = new Float64Array(P.length);
  for (let v = 0; v < D.V; v++) {
    const p = [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
    let acc = [0, 0, 0], ws = 0;
    for (let k = 0; k < 4; k++) {
      const w = D.skinWeight[4 * v + k]; if (!w) continue;
      acc = addv(acc, mul(applyBone(xf[D.skinIndex[4 * v + k]], p), w)); ws += w;
    }
    const q = ws ? mul(acc, 1 / ws) : p;
    out[3 * v] = q[0]; out[3 * v + 1] = q[1]; out[3 * v + 2] = q[2];
  }
  const J2 = J.map((b, i) => ({ name: b.name, parent: b.parent, head: xf[i].h2, tail: applyBone(xf[i], b.tail) }));
  return { P: out, J: J2 };
}
function applyBone(x, p) {
  const r = sub(p, x.h), along = dot(r, x.a);
  // natažení podél osy (jen část před koncem kosti … i za ním, aby potomci navázali)
  const r2 = addv(mul(r, x.u), mul(x.a, along * x.u * (x.s - 1)));
  return addv(x.h2, r2);
}

/** Čtyřúhelníky těla (bez pomocných těles kloubů). */
export const bodyQuads = () => D.quads;

// ---------- Podprsenka: ňadra zvednutá a stažená k sobě ----------
let breastMask = null, adjCache = null;
function adjacency() {
  if (adjCache) return adjCache;
  const a = Array.from({ length: D.V }, () => new Set());
  for (let f = 0; f < D.quads.length; f += 4) for (let k = 0; k < 4; k++) { const u = D.quads[f + k], w = D.quads[f + (k + 1) % 4]; a[u].add(w); a[w].add(u); }
  adjCache = a.map((x) => [...x]);
  return adjCache;
}
/** Maska ňader 0–1 podle toho, jak moc vrcholem hýbe tvar „velký košíček“. */
export function maskOf() {
  if (breastMask) return breastMask;
  const m = new Float32Array(D.V), t = D.tByName.get('b:female-young-averagemuscle-averageweight-maxcup-averagefirmness');
  let mx = 0;
  for (let j = D.tStart[t]; j < D.tStart[t + 1]; j++) {
    const a = Math.hypot(D.tVal[3 * j], D.tVal[3 * j + 1], D.tVal[3 * j + 2]) * D.tScale;
    m[D.tIdx[j]] = a; mx = Math.max(mx, a);
  }
  for (let v = 0; v < D.V; v++) { const x = Math.min(1, m[v] / (0.6 * mx)); m[v] = x * x * (3 - 2 * x); }
  breastMask = m;
  return m;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * Posun vrcholů (mm), který z volných ňader udělá ňadra v podprsence:
 * zvednutí (lift 0–1) a stažení k sobě (push 0–1). Část jsou tvary MakeHumanu
 * (posun nahoru, rozestup, pevnost), zbytek vlastní úprava kolem každého ňadra.
 * Vrací Float32Array D.V*3; s pohlavím (muž = 0) slábne.
 */
export function braDelta(o, lift = 0.6, push = 0.5) {
  const fem = 1 - (o.gender ?? 1);
  const out = new Float32Array(D.V * 3);
  // velká ňadra se k sobě tlačí méně, jinak by se prolnula uprostřed
  push *= clamp(1 - 1.4 * ((o.cup ?? 0.5) - 0.9), 0.15, 1);
  if (fem < 1e-3 || (lift <= 0 && push <= 0)) return out;
  const br = { ...(o.breast ?? {}) };
  br['breast-trans'] = clamp((br['breast-trans'] ?? 0) + 0.5 * lift, -1, 1);
  br['breast-dist'] = clamp((br['breast-dist'] ?? 0) - 0.6 * push, -1, 1);
  br['nipple-point'] = clamp((br['nipple-point'] ?? 0) - Math.max(lift, push), -1, 1); // látka bradavky zploští
  const A = bodyMesh(o), B = bodyMesh({ ...o, breast: br, firmness: Math.max(o.firmness ?? 0.5, 0.5 + 0.5 * lift) });
  const m = maskOf();
  for (const side of [1, -1]) {
    // střed a velikost ňadra
    let w = 0; const c = [0, 0, 0];
    for (let v = 0; v < D.V; v++) if (m[v] > 0 && B[3 * v] * side > 0) { const k = m[v] * m[v]; w += k; for (let i = 0; i < 3; i++) c[i] += k * B[3 * v + i]; }
    if (!w) continue;
    for (let i = 0; i < 3; i++) c[i] /= w;
    let r2 = 0; for (let v = 0; v < D.V; v++) if (m[v] > 0 && B[3 * v] * side > 0) r2 += m[v] * m[v] * ((B[3 * v] - c[0]) ** 2 + (B[3 * v + 1] - c[1]) ** 2);
    const R = Math.sqrt(r2 / w) * 1.6;
    for (let v = 0; v < D.V; v++) {
      const mv = m[v]; if (!mv || B[3 * v] * side < 0 || (B[3 * v] === 0 && side < 0)) continue;
      const mid = clamp(Math.abs(B[3 * v]) / (0.35 * R), 0, 1); // u prostředku hrudi se vodorovně nehýbe
      const rx = (B[3 * v] - c[0]) / R, ry = (B[3 * v + 1] - c[1]) / R;
      const lower = clamp(-ry, 0, 1), upper = clamp(ry, 0, 1), outer = clamp(rx * side, -1, 1);
      const dx = -side * push * 0.16 * R * mv * (1 + 0.6 * outer) * mid;
      const dy = lift * 0.12 * R * mv * (1 + 0.8 * lower);
      const dz = lift * 0.10 * R * mv * upper - lift * 0.05 * R * mv * lower;
      out[3 * v] = fem * (B[3 * v] - A[3 * v] + dx);
      out[3 * v + 1] = fem * (B[3 * v + 1] - A[3 * v + 1] + dy);
      out[3 * v + 2] = fem * (B[3 * v + 2] - A[3 * v + 2] + dz);
    }
  }
  // tvary MakeHumanu i mimo masku (okraje)
  for (let v = 0; v < D.V; v++) if (!m[v]) for (let i = 0; i < 3; i++) out[3 * v + i] = fem * (B[3 * v + i] - A[3 * v + i]);
  // vyhlazení posunu po povrchu (bez ostrých přechodů a lomů na okraji)
  const adj = adjacency(), act = [];
  for (let v = 0; v < D.V; v++) if (out[3 * v] || out[3 * v + 1] || out[3 * v + 2]) act.push(v);
  const region = new Set(act); for (const v of act) for (const n of adj[v]) region.add(n);
  const R2 = [...region];
  for (let it = 0; it < 20; it++) {
    const nx = new Float32Array(R2.length * 3);
    R2.forEach((v, k) => { const ns = adj[v]; for (let i = 0; i < 3; i++) { let a = 0; for (const n of ns) a += out[3 * n + i]; nx[3 * k + i] = 0.5 * out[3 * v + i] + 0.5 * a / ns.length; } });
    R2.forEach((v, k) => { for (let i = 0; i < 3; i++) out[3 * v + i] = nx[3 * k + i]; });
  }
  return out;
}
