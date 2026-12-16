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
  constructor({ name = 'Cast', vertices = [], faces = [], smooth = false } = {}) {
    this.name = name;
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
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (!seen.has(key)) seen.set(key, [a, b]);
      }
    }
    return [...seen.values()];
  }

  /** Normála plochy. */
  faceNormal(f) {
    const v = (i) => new THREE.Vector3(...this.vertices[f[i]]);
    const n = new THREE.Vector3();
    // Newellova metoda: funguje pro trojúhelníky i čtyřúhelníky.
    for (let i = 0; i < f.length; i++) {
      const a = v(i), b = v((i + 1) % f.length);
      n.x += (a.y - b.y) * (a.z + b.z);
      n.y += (a.z - b.z) * (a.x + b.x);
      n.z += (a.x - b.x) * (a.y + b.y);
    }
    return n.normalize();
  }

  /** Hladké normály ve vrcholech (průměr normál okolních ploch). */
  vertexNormals() {
    const ns = this.vertices.map(() => new THREE.Vector3());
    for (const f of this.faces) {
      const n = this.faceNormal(f);
      for (const i of f) ns[i].add(n);
    }
    return ns.map((n) => n.normalize());
  }

  /** Zvětšení/zmenšení všech vrcholů od počátku souřadnic. */
  scaled(s) {
    return new Mesh({ ...this, vertices: this.vertices.map((p) => p.map((c) => c * s)) });
  }

  /** Převod na trojúhelníkovou geometrii pro Three.js (náhled i export glTF). */
  toBufferGeometry() {
    const pos = [], nrm = [];
    const vn = this.smooth ? this.vertexNormals() : null;
    for (const f of this.faces) {
      const fn = this.faceNormal(f);
      for (let i = 1; i < f.length - 1; i++) {
        for (const k of [f[0], f[i], f[i + 1]]) {
          pos.push(...this.vertices[k]);
          const n = vn ? vn[k] : fn;
          nrm.push(n.x, n.y, n.z);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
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
