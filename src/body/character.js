// Celá postava: tělo z MakeHumanu (body.js) a hlava GNM (face/gnm.js) sešité
// v krku do jedné sítě kůže s kostrou Mixamo (+ kosti očí).
//
// Postup:
//  1. tělo podle pohlaví, věku, svalů a váhy, délky nohou a paží (natažení kostí),
//  2. hlava se posadí tak, aby středy očí seděly na oči MakeHumanu; tělo se
//     zvětší nebo zmenší tak, aby celková výška seděla (hlava zůstává ve skutečné
//     velikosti z lebky),
//  3. hlava se odřízne na kruhu hran v půlce krku, z těla se odstraní vše nad
//     vybranou smyčkou krku MakeHumanu, horní smyčky krku těla se plynule
//     přizpůsobí tvaru krku hlavy a mezera se zašije pruhem trojúhelníků,
//  4. vrcholy hlavy převezmou váhy kůže od nejbližších vrcholů těla; oči patří
//     kostem očí, zuby, dásně a jazyk kosti hlavy.
// Jednotky uvnitř: mm (osa Y nahoru, postava se dívá k +Z).
import { bodyData, bodyMesh, joints, retarget, braDelta, maskOf } from './body.js';
import { refinePlan, refineAttr, refineCornerUV, refineFaceAttr } from './refine.js';

let gnmUV = null; // Float32Array [quad][roh][u, v] z tools/face/gnm/build_skin_maps.py
export function setGnmUV(buf) { gnmUV = new Float32Array(buf); }
// Ruce mají vlastní UV a texturu (materiál 2): plošky těla → 4 rohy UV (tools/body/handskin.py).
let handUV = null;
export function setHandUV(buf) {
  const n = new Int32Array(buf, 0, 1)[0], idx = new Int32Array(buf, 4, n), uv = new Float32Array(buf, 4 + 4 * n, n * 8);
  handUV = new Map(); idx.forEach((f, j) => handUV.set(f, j)); handUV.uv = uv;
}
export const gnmUVReady = () => gnmUV !== null;

const KG = 18; // kruh hran hlavy GNM (počítáno od spodního okraje krku)
const CHIN_GNM = 12342, CHIN_MH = 5225; // spodek brady uprostřed (pevná topologie obou sítí)
const SEAM_MM = 12; // výška pruhu švu
let gnmTopoCache = null;

/** Smyčky na kůži hlavy GNM: úroveň každého vrcholu od spodního okraje. */
function gnmNeck(skinQuads) {
  if (gnmTopoCache?.src === skinQuads) return gnmTopoCache;
  const ecount = new Map(), nb = new Map();
  const key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  const link = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  for (const q of skinQuads) for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4];
    ecount.set(key(a, b), (ecount.get(key(a, b)) ?? 0) + 1); link(a, b); link(b, a);
  }
  const level = new Map(); let front = [];
  for (const [k, c] of ecount) if (c === 1) for (const v of [Math.floor(k / 65536), k % 65536]) if (!level.has(v)) { level.set(v, 0); front.push(v); }
  for (let l = 1; front.length; l++) {
    const next = [];
    for (const v of front) for (const n of nb.get(v)) if (!level.has(n)) { level.set(n, l); next.push(n); }
    front = next;
  }
  const ring = [...level].filter(([, l]) => l === KG).map(([v]) => v);
  gnmTopoCache = { src: skinQuads, level, nb, ring };
  return gnmTopoCache;
}

/** Seřadí vrcholy kruhu do smyčky: začátek vpředu uprostřed, pokračuje k +x. */
function orderRing(ring, nb, P) {
  const inRing = new Set(ring);
  let start = ring[0];
  for (const v of ring) if (Math.abs(P[3 * v]) < 8 && P[3 * v + 2] > P[3 * start + 2]) start = v;
  const nbs = [...nb.get(start)].filter((n) => inRing.has(n));
  const second = nbs.reduce((a, b) => (P[3 * a] > P[3 * b] ? a : b));
  const L = [start, second];
  while (L.length < ring.length) {
    const c = L[L.length - 1], p = L[L.length - 2];
    const n = [...nb.get(c)].find((x) => inRing.has(x) && x !== p);
    if (n === undefined || n === start) break;
    L.push(n);
  }
  return L;
}

const xz = (P, v) => [P[3 * v], P[3 * v + 2]];
function loopCenter(P, L) { let x = 0, z = 0; for (const v of L) { x += P[3 * v]; z += P[3 * v + 2]; } return [x / L.length, z / L.length]; }
/** Profil smyčky: pro úhel kolem středu poloměr a výška (lineární interpolace). */
function profile(P, L, c) {
  const pts = L.map((v) => { const dx = P[3 * v] - c[0], dz = P[3 * v + 2] - c[1]; return { a: Math.atan2(dx, dz), r: Math.hypot(dx, dz), y: P[3 * v + 1] }; })
    .sort((p, q) => p.a - q.a);
  return (a) => {
    const n = pts.length;
    let i = pts.findIndex((p) => p.a > a); if (i < 0) i = n;
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i % n];
    let a0 = p0.a, a1 = p1.a;
    if (i === 0) a0 -= 2 * Math.PI; if (i === n) a1 += 2 * Math.PI;
    const t = a1 > a0 ? (a - a0) / (a1 - a0) : 0;
    return { r: p0.r + t * (p1.r - p0.r), y: p0.y + t * (p1.y - p0.y) };
  };
}

/**
 * o: { gender, age, muscle, weight, race, cup, firmness, breast, heightMm, legs, arms }
 * head: { positions (mm), morphs }, topo: { groups, vflags }
 * Vrací { skin: {positions, faces, skinIndex, skinWeight, morphs}, parts: [...], bones, info }.
 */
export function buildCharacter(o, head, topo) {
  const D = bodyData();
  const P0 = bodyMesh(o), J0 = joints(P0);
  const legs = o.legs ?? 1, arms = o.arms ?? 1, sc = {};
  for (const s of ['Left', 'Right']) {
    sc[`mixamorig:${s}UpLeg`] = legs; sc[`mixamorig:${s}Leg`] = legs;
    sc[`mixamorig:${s}Arm`] = arms; sc[`mixamorig:${s}ForeArm`] = arms;
  }
  let { P, J } = retarget(P0, J0, sc);
  const quads = D.quads;
  const used = new Uint8Array(D.V); for (const v of quads) used[v] = 1;

  // ---- hlava: středy očí ----
  const H = head.positions, vf = topo.vflags, NV = vf.length;
  const eyeG = (bit) => { const c = [0, 0, 0]; let n = 0; for (let i = 0; i < NV; i++) if (vf[i] & bit) { for (let k = 0; k < 3; k++) c[k] += H[3 * i + k]; n++; } return c.map((x) => x / n); };
  const gL = eyeG(8), gR = eyeG(16), gMid = gL.map((x, k) => (x + gR[k]) / 2);
  const mean = (ids) => { const c = [0, 0, 0]; for (const i of ids) for (let k = 0; k < 3; k++) c[k] += P0[3 * i + k]; return c.map((x) => x / ids.length); };
  const bMid = mean(D.eyes[0]).map((x, k) => (x + mean(D.eyes[1])[k]) / 2);
  let headTopG = -1e9; for (const q of topo.groups.skin) for (const v of q) headTopG = Math.max(headTopG, H[3 * v + 1]);

  // ---- měřítko těla na výšku (chodidla na y = 0) ----
  let footY = 1e9; for (let v = 0; v < D.V; v++) if (used[v]) footY = Math.min(footY, P[3 * v + 1]);
  const target = o.heightMm ?? 1755;
  const chinB = P[3 * CHIN_MH + 1];
  const s = Math.max(0.3, (target - (headTopG - H[3 * CHIN_GNM + 1])) / (chinB - footY));
  const tr = (x, y, z) => [x * s, (y - footY) * s, z * s];
  for (let v = 0; v < D.V; v++) { const q = tr(P[3 * v], P[3 * v + 1], P[3 * v + 2]); P[3 * v] = q[0]; P[3 * v + 1] = q[1]; P[3 * v + 2] = q[2]; }
  J = J.map((b) => ({ ...b, head: tr(...b.head), tail: tr(...b.tail) }));
  const eyeB = tr(...bMid);
  // vodorovně podle očí, svisle podle brady (krk těla si zachová délku)
  const t = [eyeB[0] - gMid[0], (chinB - footY) * s - H[3 * CHIN_GNM + 1], eyeB[2] - gMid[2]];
  const HP = new Float64Array(H.length);
  for (let i = 0; i < NV; i++) for (let k = 0; k < 3; k++) HP[3 * i + k] = H[3 * i + k] + t[k];

  // ---- kruh na krku hlavy ----
  const N = gnmNeck(topo.groups.skin);
  const ringG = orderRing(N.ring, N.nb, HP);
  const cG = loopCenter(HP, ringG), profG = profile(HP, ringG, cG);

  // ---- smyčka krku těla: nejvyšší, jejíž průměrná výška je pod kruhem hlavy ----
  const meanY = (PP, L) => L.reduce((a, v) => a + PP[3 * v + 1], 0) / L.length;
  const yG = meanY(HP, ringG);
  let li = 0;
  for (let j = D.neck.length - 1; j >= 0; j--) if (meanY(P, D.neck[j]) <= yG - SEAM_MM) { li = j; break; }
  // horní smyčky těla se plynule přizpůsobí tvaru (obvodu i sklonu) krku hlavy
  const blendW = [1, 0.6, 0.25];
  const spacing = li > 0 ? (meanY(P, D.neck[li]) - meanY(P, D.neck[li - 1])) : SEAM_MM;
  blendW.forEach((w, d) => {
    const L = D.neck[li - d]; if (!L) return;
    const c = loopCenter(P, L), c2 = [c[0] + w * (cG[0] - c[0]), c[1] + w * (cG[1] - c[1])];
    for (const v of L) {
      const dx = P[3 * v] - c[0], dz = P[3 * v + 2] - c[1], a = Math.atan2(dx, dz), r = Math.hypot(dx, dz);
      const g = profG(a), r2 = r + w * (g.r - r);
      P[3 * v] = c2[0] + Math.sin(a) * r2; P[3 * v + 2] = c2[1] + Math.cos(a) * r2;
      P[3 * v + 1] += w * (g.y - SEAM_MM - d * spacing - P[3 * v + 1]);
    }
  });
  const ringB = D.neck[li];

  // ---- odstranit z těla vše nad smyčkou (záplava od temene) ----
  const nQ = quads.length / 4, ekey = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  const edgeFaces = new Map();
  for (let f = 0; f < nQ; f++) for (let k = 0; k < 4; k++) {
    const e = ekey(quads[4 * f + k], quads[4 * f + (k + 1) % 4]);
    if (!edgeFaces.has(e)) edgeFaces.set(e, []); edgeFaces.get(e).push(f);
  }
  const wall = new Set(ringB.map((v, i) => ekey(v, ringB[(i + 1) % ringB.length])));
  const gone = new Uint8Array(nQ);
  let stack = []; for (let f = 0; f < nQ; f++) for (let k = 0; k < 4; k++) if (quads[4 * f + k] === D.headTop) { stack.push(f); gone[f] = 1; }
  while (stack.length) {
    const f = stack.pop();
    for (let k = 0; k < 4; k++) {
      const e = ekey(quads[4 * f + k], quads[4 * f + (k + 1) % 4]);
      if (wall.has(e)) continue;
      for (const g of edgeFaces.get(e)) if (!gone[g]) { gone[g] = 1; stack.push(g); }
    }
  }

  // ---- složení sítě kůže: tělo + hlava + šev ----
  const pos = [], bmap = new Int32Array(D.V).fill(-1), gmap = new Int32Array(NV).fill(-1);
  const faces = [];
  const bv = (v) => { if (bmap[v] < 0) { bmap[v] = pos.length / 3; pos.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); } return bmap[v]; };
  // UV po rozích ploch a materiál (0 kůže těla, 1 kůže hlavy, 2 ruce)
  const uvs = [], mats = [];
  const buv = (f, k) => { const i = D.quadUV[4 * f + k]; return [D.uv[2 * i], D.uv[2 * i + 1]]; };
  for (let f = 0; f < nQ; f++) if (!gone[f]) {
    faces.push([0, 1, 2, 3].map((k) => bv(quads[4 * f + k])));
    const hj = handUV?.get(f);
    if (hj !== undefined) { uvs.push([0, 1, 2, 3].map((k) => [handUV.uv[8 * hj + 2 * k], handUV.uv[8 * hj + 2 * k + 1]])); mats.push(2); }
    else { uvs.push([0, 1, 2, 3].map((k) => buv(f, k))); mats.push(0); }
  }
  const nBody = pos.length / 3;
  const gv = (v) => { if (gmap[v] < 0) { gmap[v] = pos.length / 3; pos.push(HP[3 * v], HP[3 * v + 1], HP[3 * v + 2]); } return gmap[v]; };
  topo.groups.skin.forEach((q, j) => {
    if (!q.every((v) => N.level.get(v) >= KG)) return;
    faces.push(q.map(gv)); mats.push(1);
    const qi = topo.quadIndex.skin[j];
    uvs.push([0, 1, 2, 3].map((k) => (gnmUV ? [gnmUV[(4 * qi + k) * 2], gnmUV[(4 * qi + k) * 2 + 1]] : [0, 0])));
  });
  // šev: dvě smyčky (tělo dole, hlava nahoře) spárované podle úhlu kolem krku
  const cB = loopCenter(P, ringB);
  const ang = (PP, v, c) => { let a = Math.atan2(PP[3 * v] - c[0], PP[3 * v + 2] - c[1]); return a < 0 ? a + 2 * Math.PI : a; };
  const param = (PP, L, c) => { const a = L.map((v) => ang(PP, v, c)); const a0 = a[0]; return a.map((x) => { let d = x - a0; if (d < -1e-9) d += 2 * Math.PI; return d; }); };
  // obě smyčky jdou od přední strany k +x; úhel atan2(x, z) roste stejným směrem
  const pB = param(P, ringB, cB), pG = param(HP, ringG, cG);
  pB.push(2 * Math.PI); pG.push(2 * Math.PI);
  const seam = [];
  let i = 0, k = 0;
  const nb_ = ringB.length, ng = ringG.length;
  while (i < nb_ || k < ng) {
    const b0 = bv(ringB[i % nb_]), g0 = gv(ringG[k % ng]);
    if (k >= ng || (i < nb_ && pB[i + 1] <= pG[k + 1])) { seam.push([b0, bv(ringB[(i + 1) % nb_]), g0]); i++; } else { seam.push([b0, gv(ringG[(k + 1) % ng]), g0]); k++; }
  }
  // směr trojúhelníků: normála ven z krku
  const tn = (f) => {
    const p = f.map((v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]);
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    return n[0] * (p[0][0] - cB[0]) + n[2] * (p[0][2] - cB[1]);
  };
  const flip = seam.reduce((acc, f) => acc + Math.sign(tn(f)), 0) < 0;
  // UV švu (patří k tělu): vrcholy těla mají své UV, vrcholy hlavy dostanou UV
  // z odstraněné smyčky krku těla nad švem (podle úhlu kolem krku)
  const vUV = new Map();
  for (let f = 0; f < nQ; f++) for (let k = 0; k < 4; k++) { const v = quads[4 * f + k]; if (!vUV.has(v)) vUV.set(v, buv(f, k)); }
  const upper = D.neck[li + 1] ?? ringB, cU = loopCenter(P, upper);
  const upts = upper.map((v) => ({ a: ang(P, v, cU), uv: vUV.get(v) })).sort((x, y) => x.a - y.a);
  const uvAt = (a) => {
    const n = upts.length; let i = upts.findIndex((p) => p.a > a); if (i < 0) i = n;
    const p0 = upts[(i - 1 + n) % n], p1 = upts[i % n];
    let a0 = p0.a, a1 = p1.a; if (i === 0) a0 -= 2 * Math.PI; if (i === n) a1 += 2 * Math.PI;
    const t2 = a1 > a0 ? (a - a0) / (a1 - a0) : 0;
    // na švu UV (skok souřadnic) raději bližší bod
    if (Math.abs(p1.uv[0] - p0.uv[0]) > 0.1) return (t2 < 0.5 ? p0 : p1).uv;
    return [p0.uv[0] + t2 * (p1.uv[0] - p0.uv[0]), p0.uv[1] + t2 * (p1.uv[1] - p0.uv[1])];
  };
  const bodyOf = new Map(); ringB.forEach((v) => bodyOf.set(bmap[v], v));
  const headOf = new Map(); ringG.forEach((v) => headOf.set(gmap[v], v));
  for (const f of seam) {
    const g = flip ? [f[0], f[2], f[1]] : f;
    faces.push(g); mats.push(0);
    uvs.push(g.map((v) => (bodyOf.has(v) ? vUV.get(bodyOf.get(v)) : uvAt(ang(HP, headOf.get(v), cU)))));
  }

  // ---- vyhlazení švu: obě smyčky a jejich sousedé (pár kroků Laplaceova vyhlazení) ----
  {
    const sel = new Set([...ringB.map((v) => bmap[v]), ...ringG.map((v) => gmap[v])]);
    for (const v of D.neck[li - 1] ?? []) if (bmap[v] >= 0) sel.add(bmap[v]);
    for (const [v, l] of N.level) if (l === KG + 1 && gmap[v] >= 0) sel.add(gmap[v]);
    const adj = new Map([...sel].map((v) => [v, new Set()]));
    for (const f of faces) for (let a = 0; a < f.length; a++) {
      const u = f[a], w = f[(a + 1) % f.length];
      if (adj.has(u)) adj.get(u).add(w); if (adj.has(w)) adj.get(w).add(u);
    }
    for (let it = 0; it < 4; it++) {
      const upd = [];
      for (const [v, ns] of adj) {
        const m = [0, 0, 0]; for (const n of ns) for (let c = 0; c < 3; c++) m[c] += pos[3 * n + c];
        upd.push([v, m.map((x) => x / ns.size)]);
      }
      for (const [v, m] of upd) for (let c = 0; c < 3; c++) pos[3 * v + c] += 0.5 * (m[c] - pos[3 * v + c]);
    }
  }

  // ---- kosti: Mixamo + oči ----
  const bones = J.map((b) => ({ name: b.name, parent: b.parent, head: b.head }));
  const headBone = bones.findIndex((b) => b.name === 'mixamorig:Head');
  const eyeL = gL.map((x, c) => x + t[c]), eyeR = gR.map((x, c) => x + t[c]);
  const sideL = eyeL[0] >= 0 ? 'Left' : 'Right';
  bones.push({ name: `mixamorig:${sideL}Eye`, parent: headBone, head: eyeL });
  bones.push({ name: `mixamorig:${sideL === 'Left' ? 'Right' : 'Left'}Eye`, parent: headBone, head: eyeR });

  // ---- váhy kůže: tělo z dat, hlava od nejbližšího vrcholu těla (i odstraněného) ----
  const nAll = pos.length / 3;
  const skinIndex = new Uint16Array(nAll * 4), skinWeight = new Float32Array(nAll * 4);
  const copyW = (dst, v) => { for (let c = 0; c < 4; c++) { skinIndex[4 * dst + c] = D.skinIndex[4 * v + c]; skinWeight[4 * dst + c] = D.skinWeight[4 * v + c] / 255; } };
  for (let v = 0; v < D.V; v++) if (bmap[v] >= 0) copyW(bmap[v], v);
  const cell = 25, grid = new Map(), gk = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const headY = J[headBone].head[1] - 200;
  for (let v = 0; v < D.V; v++) if (used[v] && P[3 * v + 1] > headY) { const kk = gk(P[3 * v], P[3 * v + 1], P[3 * v + 2]); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(v); }
  for (let g = 0; g < NV; g++) {
    if (gmap[g] < 0) continue;
    const x = HP[3 * g], y = HP[3 * g + 1], z = HP[3 * g + 2];
    let best = -1, bd = Infinity;
    for (let r = 1; r <= 4 && best < 0; r++) {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
        for (const v of grid.get(`${cx + a},${cy + b},${cz + c}`) ?? []) {
          const d = (P[3 * v] - x) ** 2 + (P[3 * v + 1] - y) ** 2 + (P[3 * v + 2] - z) ** 2;
          if (d < bd) { bd = d; best = v; }
        }
      }
    }
    if (best >= 0) copyW(gmap[g], best); else { skinIndex[4 * gmap[g]] = headBone; skinWeight[4 * gmap[g]] = 1; }
  }

  // ---- vyhlazení vah v krku: hlava a tělo se na švu ohýbají plynule ----
  {
    const neckB = bones.findIndex((b) => b.name === 'mixamorig:Neck');
    const yS = J[headBone].head[1];
    const region = [];
    for (let v = 0; v < nAll; v++) {
      const y = pos[3 * v + 1];
      if (y < yS - 140 || y > yS + 40) continue;
      for (let c = 0; c < 4; c++) if (skinWeight[4 * v + c] > 0 && (skinIndex[4 * v + c] === headBone || skinIndex[4 * v + c] === neckB)) { region.push(v); break; }
    }
    const inR = new Set(region), adj = new Map(region.map((v) => [v, new Set()]));
    for (const f of faces) for (let a = 0; a < f.length; a++) {
      const u = f[a], w = f[(a + 1) % f.length];
      if (inR.has(u)) adj.get(u).add(w); if (inR.has(w)) adj.get(w).add(u);
    }
    let W = new Map();
    const get = (v) => { if (W.has(v)) return W.get(v); const m = new Map(); for (let c = 0; c < 4; c++) if (skinWeight[4 * v + c] > 0) m.set(skinIndex[4 * v + c], skinWeight[4 * v + c]); return m; };
    for (let it = 0; it < 12; it++) {
      const next = new Map();
      for (const v of region) {
        const m = new Map(get(v)); const ns = adj.get(v);
        for (const [b, w] of m) m.set(b, w * 0.5);
        for (const n of ns) for (const [b, w] of get(n)) m.set(b, (m.get(b) ?? 0) + 0.5 * w / ns.size);
        next.set(v, m);
      }
      W = next;
    }
    for (const [v, m] of W) {
      const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, [, w]) => a + w, 0) || 1;
      for (let c = 0; c < 4; c++) { skinIndex[4 * v + c] = top[c]?.[0] ?? 0; skinWeight[4 * v + c] = top[c] ? top[c][1] / sum : 0; }
    }
  }

  // ---- tvar „podprsenka“ (posun jen trupu, proto stačí měřítko) ----
  const bra = new Float32Array(nAll * 3);
  {
    const d = braDelta(o, o.braLift ?? 0.6, o.braPush ?? 0.5);
    for (let v = 0; v < D.V; v++) if (bmap[v] >= 0) for (let c = 0; c < 3; c++) bra[3 * bmap[v] + c] = d[3 * v + c] * s;
  }

  // ---- jemnější síť v oblasti ňader (dělení ploch, plynulejší obrys) ----
  const mask = maskOf();
  const isBody = new Uint8Array(nAll); for (let v = 0; v < D.V; v++) if (bmap[v] >= 0) isBody[bmap[v]] = 1;
  const bodyOfMerged = (v) => isBody[v] === 1;
  let vm = new Float64Array(nAll);
  for (let v = 0; v < D.V; v++) if (bmap[v] >= 0) vm[bmap[v]] = mask[v];
  // oblast rozšířit o dva pruhy ploch, aby se zjemnil i záhyb pod prsy
  for (let it = 0; it < 2; it++) {
    const add = [];
    for (const f of faces) if (f.length === 4 && f.some((v) => vm[v] > 0.02) && f.every(bodyOfMerged)) for (const v of f) if (vm[v] <= 0.02) add.push(v);
    for (const v of add) vm[v] = 0.03;
  }
  let fpos = pos, ffaces = faces, fbra = bra, fsi = skinIndex, fsw = skinWeight, fuvs = uvs, fmats = mats;
  const levels = o.refine ?? 2;
  for (let level = 0; level < levels; level++) {
    const n0 = fpos.length / 3;
    const plan = refinePlan(n0, ffaces, (f) => f.every((v) => vm[v] > 0.02 + 0.1 * level));
    if (!plan.rows.length) break;
    fpos = refineAttr(plan, fpos, 3); fbra = refineAttr(plan, fbra, 3); vm = refineAttr(plan, vm, 1);
    // váhy kůže: průměr podle stejných koeficientů, pak 4 nejsilnější kosti
    const n1 = n0 + plan.rows.length, si = new Uint16Array(n1 * 4), sw = new Float32Array(n1 * 4);
    si.set(fsi); sw.set(fsw);
    const mix = (dst, row) => {
      const acc = new Map();
      for (const [u, w] of row) for (let c = 0; c < 4; c++) if (fsw[4 * u + c] > 0) acc.set(fsi[4 * u + c], (acc.get(fsi[4 * u + c]) ?? 0) + w * fsw[4 * u + c]);
      const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((x, [, w]) => x + w, 0) || 1;
      for (let c = 0; c < 4; c++) { si[4 * dst + c] = top[c]?.[0] ?? 0; sw[4 * dst + c] = top[c] ? top[c][1] / sum : 0; }
    };
    plan.rows.forEach((row, r) => mix(n0 + r, row));
    for (const [v, row] of plan.moved) mix(v, row);
    fsi = si; fsw = sw; ffaces = plan.faces;
    fuvs = refineCornerUV(plan, fuvs); fmats = refineFaceAttr(plan, fmats);
  }

  // UV v konvenci glTF (počátek vlevo nahoře): v → 1 − v
  fuvs = fuvs.map((f) => f.map(([u, v]) => [u, 1 - v]));
  return { uvs: fuvs, mats: fmats, positions: fpos, faces: ffaces, nBody, bra: fbra, skinIndex: fsi, skinWeight: fsw, gmap, bones, headOffset: t, eyes: { L: eyeL, R: eyeR }, scale: s, neckLoop: li, heightMm: Math.max(...pos.filter((_, j) => j % 3 === 1)) };
}
