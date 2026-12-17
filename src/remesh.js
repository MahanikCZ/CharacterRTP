import { prepareShapes, bodyDistance } from './sdf.js';

/**
 * Retopologie: z těles postavy vytvoří jedno uzavřené tělo pokryté sítí
 * čtyřúhelníků (quadů).
 *
 * 1. Tělesa se spojí hladkým sjednocením vzdálenostních polí (sdf.js),
 *    takže v kloubech vzniknou plynulé přechody a proporce zůstanou.
 * 2. Prostor se rozdělí na mřížku krychliček o hraně `cell` (hustota sítě).
 *    Pole se počítá jen v blocích blízko těles, prázdný prostor se přeskočí.
 * 3. Metoda „Surface Nets“: každá krychlička, kterou prochází povrch, dostane
 *    jeden vrchol a každá hrana mřížky, která povrch protíná, dá jeden
 *    čtyřúhelník. Výsledek je uzavřená síť ze samých čtyřúhelníků.
 * 4. Vyhlazení: vrcholy se rovnoměrně rozprostřou a znovu přitáhnou na povrch.
 *
 * @param shapes  popisy těles (mesh.shape z primitives.js)
 * @param opts    { cell: hrana krychličky v m, blend: zaoblení spojů v m, smooth: počet kroků vyhlazení }
 * @param progress volitelná funkce (text, 0–1) pro zobrazení průběhu
 * @returns { positions: Float32Array, normals: Float32Array, quads: Uint32Array }
 */
export function remesh(shapes, { cell, blend, smooth = 4 }, progress = () => {}) {
  const S = prepareShapes(shapes, blend);
  // Tenké kosti lebky (jařmové oblouky, stěny očnic) jsou tenčí než krychlička
  // sítě a mřížka by je minula (díry). Proto se lebka pro síť mírně „nafoukne“.
  for (const s of S) if (s.t === 'grid') s.off = Math.min(0.45 * cell, 3 * s.s);
  // Stejně u tenkých trubek (konce prstů): aby se nerozpadly, mají poloměr aspoň asi 0,9 krychličky.
  for (const s of S) if (s.t === 'tube') s.off = Math.max(0, Math.min(0.6 * cell, 0.9 * cell - Math.min(...s.r)));
  const B = 8; // velikost bloku v krychličkách
  const pad = blend + 3 * cell;

  // Obálka celého těla a mřížka.
  const lo = [0, 1, 2].map((i) => Math.min(...S.map((s) => s.min[i])) - pad);
  const hi = [0, 1, 2].map((i) => Math.max(...S.map((s) => s.max[i])) + pad);
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell)); // počet krychliček
  const nb = n.map((v) => Math.ceil(v / B)); // počet bloků
  const blockKey = (bx, by, bz) => bx + nb[0] * (by + nb[1] * bz);

  // Ke každému bloku seznam těles, která do něj zasahují.
  const blocks = new Map();
  const reach = blend + 2 * cell;
  for (const s of S) {
    const b0 = [0, 1, 2].map((i) => Math.max(0, Math.floor((s.min[i] - reach - lo[i]) / cell / B)));
    const b1 = [0, 1, 2].map((i) => Math.min(nb[i] - 1, Math.floor((s.max[i] + reach - lo[i]) / cell / B)));
    for (let z = b0[2]; z <= b1[2]; z++) for (let y = b0[1]; y <= b1[1]; y++) for (let x = b0[0]; x <= b1[0]; x++) {
      const key = blockKey(x, y, z);
      if (!blocks.has(key)) blocks.set(key, { x, y, z, list: [] });
      blocks.get(key).list.push(s);
    }
  }

  // Vyhodnocení pole v rozích krychliček každého bloku.
  const P = B + 1;
  const cellKey = (i, j, k) => i + n[0] * (j + n[1] * k);
  const vertexOf = new Map(); // index krychličky → index vrcholu
  const pos = [];
  const signs = new Map(); // krychlička → bitová maska znamének 8 rohů
  let done = 0;
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const val = new Float32Array(P * P * P);

  // Rychlý test: když je střed bloku od povrchu dál, než je polovina
  // úhlopříčky bloku (s rezervou), povrch blokem neprochází a blok přeskočíme.
  const halfDiag = (Math.sqrt(3) * B * cell) / 2;
  for (const blk of blocks.values()) {
    const ox = blk.x * B, oy = blk.y * B, oz = blk.z * B;
    const mid = bodyDistance(blk.list, lo[0] + (ox + B / 2) * cell, lo[1] + (oy + B / 2) * cell, lo[2] + (oz + B / 2) * cell);
    if (Math.abs(mid) > 1.5 * halfDiag + cell) { if (++done % 200 === 0) progress('Počítám povrch těla', (0.6 * done) / blocks.size); continue; }
    let any = false, neg = false, posv = false;
    for (let k = 0; k < P; k++) for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
      const d = bodyDistance(blk.list, lo[0] + (ox + i) * cell, lo[1] + (oy + j) * cell, lo[2] + (oz + k) * cell);
      val[i + P * (j + P * k)] = d;
      if (d < 0) neg = true; else posv = true;
    }
    any = neg && posv;
    if (any) {
      for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
        const gi = ox + i, gj = oy + j, gk = oz + k;
        if (gi >= n[0] || gj >= n[1] || gk >= n[2]) continue;
        let mask = 0;
        const c = [];
        for (let m = 0; m < 8; m++) {
          const [a, b, e] = corner[m];
          const v = val[i + a + P * (j + b + P * (k + e))];
          c.push(v);
          if (v < 0) mask |= 1 << m;
        }
        if (mask === 0 || mask === 255) continue;
        // Vrchol = průměr průsečíků povrchu s hranami krychličky.
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [e0, e1] of edges) {
          if ((c[e0] < 0) === (c[e1] < 0)) continue;
          const t = c[e0] / (c[e0] - c[e1]);
          const p0 = corner[e0], p1 = corner[e1];
          sx += p0[0] + t * (p1[0] - p0[0]);
          sy += p0[1] + t * (p1[1] - p0[1]);
          sz += p0[2] + t * (p1[2] - p0[2]);
          cnt++;
        }
        const key = cellKey(gi, gj, gk);
        vertexOf.set(key, pos.length / 3);
        signs.set(key, mask);
        pos.push(lo[0] + (gi + sx / cnt) * cell, lo[1] + (gj + sy / cnt) * cell, lo[2] + (gk + sz / cnt) * cell);
      }
    }
    if (++done % 200 === 0) progress('Počítám povrch těla', (0.6 * done) / blocks.size);
  }

  // Čtyřúhelníky: pro každou hranu mřížky, kterou protíná povrch, spoj vrcholy
  // čtyř krychliček kolem ní. Pořadí vrcholů volíme tak, aby normála mířila ven.
  progress('Skládám čtyřúhelníky', 0.65);
  const quads = [];
  for (const [key, mask] of signs) {
    const gi = key % n[0], gj = Math.floor(key / n[0]) % n[1], gk = Math.floor(key / (n[0] * n[1]));
    const inside0 = (mask & 1) !== 0; // roh (0,0,0)
    // Hrany z rohu (0,0,0) ve směru +X, +Y, +Z; sousední krychličky leží v -1 ostatních os.
    const dirs = [
      [1 << 1, [0, -1, 0], [0, 0, -1]], // roh (1,0,0)
      [1 << 2, [0, 0, -1], [-1, 0, 0]], // roh (0,1,0)
      [1 << 4, [-1, 0, 0], [0, -1, 0]], // roh (0,0,1)
    ];
    for (const [bit, u, v] of dirs) {
      if (inside0 === ((mask & bit) !== 0)) continue;
      if (gi + u[0] + v[0] < 0 || gj + u[1] + v[1] < 0 || gk + u[2] + v[2] < 0) continue;
      const c0 = key;
      const c1 = cellKey(gi + u[0], gj + u[1], gk + u[2]);
      const c2 = cellKey(gi + u[0] + v[0], gj + u[1] + v[1], gk + u[2] + v[2]);
      const c3 = cellKey(gi + v[0], gj + v[1], gk + v[2]);
      const q = [c0, c1, c2, c3].map((c) => vertexOf.get(c));
      if (q.some((x) => x === undefined)) continue;
      quads.push(...(inside0 ? q : [q[3], q[2], q[1], q[0]]));
    }
  }

  // Funkce pole pro libovolný bod (pro vyhlazení a normály).
  const field = (x, y, z) => {
    const bx = Math.floor((x - lo[0]) / cell / B), by = Math.floor((y - lo[1]) / cell / B), bz = Math.floor((z - lo[2]) / cell / B);
    const blk = blocks.get(blockKey(bx, by, bz));
    return blk ? bodyDistance(blk.list, x, y, z) : cell;
  };
  const eps = cell * 0.25;
  const grad = (x, y, z) => {
    const gx = field(x + eps, y, z) - field(x - eps, y, z);
    const gy = field(x, y + eps, z) - field(x, y - eps, z);
    const gz = field(x, y, z + eps) - field(x, y, z - eps);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };

  // Vyhlazení: posun k průměru sousedů (rovnoměrnější čtyřúhelníky)
  // a přitažení zpět na povrch, aby se nezměnil tvar.
  const nv = pos.length / 3;
  const P3 = new Float64Array(pos);
  const nbrs = Array.from({ length: nv }, () => new Set());
  for (let f = 0; f < quads.length; f += 4) {
    for (let e = 0; e < 4; e++) {
      const a = quads[f + e], b = quads[f + ((e + 1) % 4)];
      nbrs[a].add(b); nbrs[b].add(a);
    }
  }
  const project = (i) => {
    for (let it = 0; it < 3; it++) {
      const x = P3[3 * i], y = P3[3 * i + 1], z = P3[3 * i + 2];
      const d = field(x, y, z);
      if (Math.abs(d) < cell * 1e-3) break;
      const g = grad(x, y, z);
      P3[3 * i] -= d * g[0]; P3[3 * i + 1] -= d * g[1]; P3[3 * i + 2] -= d * g[2];
    }
  };
  for (let it = 0; it < smooth; it++) {
    const next = new Float64Array(P3);
    for (let i = 0; i < nv; i++) {
      if (!nbrs[i].size) continue;
      let ax = 0, ay = 0, az = 0;
      for (const j of nbrs[i]) { ax += P3[3 * j]; ay += P3[3 * j + 1]; az += P3[3 * j + 2]; }
      const c = nbrs[i].size;
      next[3 * i] = 0.5 * P3[3 * i] + (0.5 * ax) / c;
      next[3 * i + 1] = 0.5 * P3[3 * i + 1] + (0.5 * ay) / c;
      next[3 * i + 2] = 0.5 * P3[3 * i + 2] + (0.5 * az) / c;
    }
    P3.set(next);
    for (let i = 0; i < nv; i++) project(i);
    progress('Vyhlazuji síť', 0.7 + (0.25 * (it + 1)) / smooth);
  }
  if (!smooth) for (let i = 0; i < nv; i++) project(i);

  // Normály z pole (přesnější než z ploch sítě).
  const normals = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) normals.set(grad(P3[3 * i], P3[3 * i + 1], P3[3 * i + 2]), 3 * i);
  progress('Hotovo', 1);
  return { positions: new Float32Array(P3), normals, quads: new Uint32Array(quads) };
}
