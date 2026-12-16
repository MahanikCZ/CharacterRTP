import * as THREE from 'three';

/**
 * Polygonová síť jedné části postavy: seznam vrcholů a ploch (plocha = indexy
 * vrcholů proti směru hodinových ručiček při pohledu zvenku). Hrany se
 * odvozují z ploch. Později ji nahradí plná half-edge struktura, rozhraní
 * (vertices / faces / edges) ale zůstane stejné.
 *
 * smooth = false: ostré hrany (každá plocha má vlastní normálu, např. kvádr)
 * smooth = true:  hladké stínování (normály se průměrují, např. koule)
 */
export class Mesh {
  constructor({ name = 'Cast', vertices = [], faces = [], smooth = false, normals = null } = {}) {
    this.name = name;
    this.normals = normals; // volitelně hotové normály ve vrcholech (např. z retopologie)
    this.vertices = vertices; // [[x, y, z], ...]
    this.faces = faces;       // [[i0, i1, i2, (i3)], ...]
    this.smooth = smooth;
  }

  /** Unikátní hrany jako dvojice indexů vrcholů. */
  get edges() {
    const seen = new Map();
    for (const f of this.faces) {
      for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length];
        const key = a < b ? a * 1e6 + b : b * 1e6 + a;
        if (!seen.has(key)) seen.set(key, [a, b]);
      }
    }
    return [...seen.values()];
  }

  /** Normála plochy (Newellova metoda: funguje pro trojúhelníky i čtyřúhelníky). */
  faceNormal(f) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < f.length; i++) {
      const a = this.vertices[f[i]], b = this.vertices[f[(i + 1) % f.length]];
      x += (a[1] - b[1]) * (a[2] + b[2]);
      y += (a[2] - b[2]) * (a[0] + b[0]);
      z += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /** Hladké normály ve vrcholech (průměr normál okolních ploch). */
  vertexNormals() {
    if (this.normals) return this.normals;
    const ns = this.vertices.map(() => [0, 0, 0]);
    for (const f of this.faces) {
      const n = this.faceNormal(f);
      for (const i of f) { ns[i][0] += n[0]; ns[i][1] += n[1]; ns[i][2] += n[2]; }
    }
    return ns.map(([x, y, z]) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; });
  }

  /** Převod na trojúhelníkovou geometrii pro Three.js (náhled i export glTF). */
  toBufferGeometry() {
    // Hladká síť: vrcholy se sdílí mezi plochami (indexovaná geometrie, menší soubor).
    if (this.smooth) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices.flat(), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.vertexNormals().flat(), 3));
      const idx = [];
      for (const f of this.faces) for (let i = 1; i < f.length - 1; i++) idx.push(f[0], f[i], f[i + 1]);
      g.setIndex(idx);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    }
    const pos = [], nrm = [];
    const vn = this.smooth ? this.vertexNormals() : null;
    for (const f of this.faces) {
      const fn = this.faceNormal(f);
      for (let i = 1; i < f.length - 1; i++) {
        for (const k of [f[0], f[i], f[i + 1]]) {
          pos.push(...this.vertices[k]);
          nrm.push(...(vn ? vn[k] : fn));
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex([...Array(pos.length / 3).keys()]); // aby šla spojit s hladkými částmi
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  /** Geometrie čar pro zobrazení hran. */
  toEdgesGeometry() {
    const pos = [];
    for (const [a, b] of this.edges) pos.push(...this.vertices[a], ...this.vertices[b]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }
}
