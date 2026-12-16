import { Mesh } from '../mesh.js';

/**
 * Sekce „Kvádr“. Každá sekce je samostatný modul:
 *  - id, name: identifikace a název v levém panelu
 *  - props: definice vlastností (pravý panel se z nich vygeneruje sám)
 *  - build(values, all): vytvoří síť z hodnot (all = hodnoty všech sekcí)
 */
export default {
  id: 'box',
  name: 'Kvádr',
  props: [
    { key: 'length', label: 'Délka', axis: 'Z', min: 0.1, max: 10, step: 0.01, default: 2, unit: 'm' },
    { key: 'width', label: 'Šířka', axis: 'X', min: 0.1, max: 5, step: 0.01, default: 1, unit: 'm' },
    { key: 'depth', label: 'Hloubka (výška)', axis: 'Y', min: 0.1, max: 5, step: 0.01, default: 1, unit: 'm' },
  ],

  build({ length, width, depth }) {
    const hx = width / 2, hy = depth / 2, hz = length / 2;
    // 8 vrcholů, index = (x kladné ? 1 : 0) + (y kladné ? 2 : 0) + (z kladné ? 4 : 0)
    const vertices = [];
    for (let i = 0; i < 8; i++) {
      vertices.push([i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz]);
    }
    // 6 ploch. Plochy +Z a -Z jsou „koncové plochy“ (rozměr = šířka × hloubka).
    const faces = [
      [5, 1, 3, 7], // +X
      [0, 4, 6, 2], // -X
      [2, 6, 7, 3], // +Y
      [0, 1, 5, 4], // -Y
      [4, 5, 7, 6], // +Z koncová plocha
      [1, 0, 2, 3], // -Z koncová plocha
    ];
    return new Mesh({ name: 'Kvadr', vertices, faces });
  },
};
