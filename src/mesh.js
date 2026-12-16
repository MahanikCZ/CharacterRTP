import * as THREE from 'three';

/**
 * Jednoduchá polygonová síť: seznam vrcholů a ploch (plocha = seznam indexů
 * vrcholů proti směru hodinových ručiček při pohledu zvenku).
 * Hrany se odvozují z ploch. Později ji nahradí plná half-edge struktura,
 * rozhraní (vertices / faces / edges) ale zůstane stejné.
 */
export class Mesh {
  constructor(vertices = [], faces = []) {
    this.vertices = vertices; // [[x, y, z], ...]
    this.faces = faces;       // [[i0, i1, i2, i3], ...]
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

  /**
   * Převod na geometrii pro Three.js. Každá plocha dostane vlastní kopie
   * vrcholů, aby měla ostré hrany (ploché stínování) – to je správně i pro export.
   */
  toBufferGeometry() {
    const pos = [], nrm = [], uv = [];
    const v = this.vertices.map((p) => new THREE.Vector3(...p));
    for (const f of this.faces) {
      const n = new THREE.Vector3()
        .subVectors(v[f[1]], v[f[0]])
        .cross(new THREE.Vector3().subVectors(v[f[2]], v[f[0]]))
        .normalize();
      const quadUV = [[0, 0], [1, 0], [1, 1], [0, 1]];
      // Rozdělení plochy na trojúhelníky (vějíř od prvního vrcholu).
      for (let i = 1; i < f.length - 1; i++) {
        for (const k of [0, i, i + 1]) {
          const p = v[f[k]];
          pos.push(p.x, p.y, p.z);
          nrm.push(n.x, n.y, n.z);
          uv.push(...(quadUV[k] ?? [0, 0]));
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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
