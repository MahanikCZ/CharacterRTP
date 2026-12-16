import { Mesh } from '../mesh.js';

// Boční plochy kvádru, na které jde kouli přilepit.
// normal = osa a směr ven z plochy, side = vodorovná osa na ploše.
const FACES = {
  front: { label: 'Přední (+Z)', normal: ['z', 1], side: 'x' },
  back: { label: 'Zadní (−Z)', normal: ['z', -1], side: 'x' },
  right: { label: 'Pravá (+X)', normal: ['x', 1], side: 'z' },
  left: { label: 'Levá (−X)', normal: ['x', -1], side: 'z' },
};

/** UV koule: rings × segments čtyřúhelníků, u pólů trojúhelníky. */
function uvSphere(r, [cx, cy, cz], segments = 32, rings = 16) {
  const vertices = [[cx, cy + r, cz]]; // horní pól
  for (let i = 1; i < rings; i++) {
    const phi = (Math.PI * i) / rings;
    for (let j = 0; j < segments; j++) {
      const th = (2 * Math.PI * j) / segments;
      vertices.push([cx + r * Math.sin(phi) * Math.cos(th), cy + r * Math.cos(phi), cz - r * Math.sin(phi) * Math.sin(th)]);
    }
  }
  const bottom = vertices.length;
  vertices.push([cx, cy - r, cz]); // dolní pól
  const at = (ring, seg) => 1 + (ring - 1) * segments + (seg % segments);
  const faces = [];
  for (let j = 0; j < segments; j++) {
    faces.push([0, at(1, j), at(1, j + 1)]);
    for (let i = 1; i < rings - 1; i++) faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    faces.push([at(rings - 1, j), bottom, at(rings - 1, j + 1)]);
  }
  return { vertices, faces };
}

export default {
  id: 'sphere',
  name: 'Koule',
  props: [
    {
      key: 'face', label: 'Plocha kvádru', type: 'select', default: 'front',
      options: Object.entries(FACES).map(([value, f]) => ({ value, label: f.label })),
    },
    { key: 'diameter', label: 'Průměr', min: 0.05, max: 5, step: 0.01, default: 0.5, unit: 'm' },
    { key: 'offsetV', label: 'Posun nahoru / dolů', axis: 'od 3/4 výšky', min: -2.5, max: 2.5, step: 0.01, default: 0, unit: 'm' },
    { key: 'offsetH', label: 'Posun do strany', axis: 'od středu plochy', min: -2.5, max: 2.5, step: 0.01, default: 0, unit: 'm' },
  ],

  /**
   * Koule se plochy kvádru vždy dotýká (je k ní přesně přilehlá): její střed
   * leží ve vzdálenosti poloměru před plochou. Výchozí výška středu je 3/4
   * výšky kvádru. Posuny se omezí tak, aby bod dotyku zůstal na ploše.
   */
  build({ face, diameter, offsetV, offsetH }, all) {
    const box = all.box;
    const half = { x: box.width / 2, y: box.depth / 2, z: box.length / 2 };
    const f = FACES[face] ?? FACES.front;
    const r = diameter / 2;
    const clamp = (v, h) => Math.min(h, Math.max(-h, v));
    const c = { x: 0, y: 0, z: 0 };
    c.y = clamp(-half.y + 0.75 * box.depth + offsetV, half.y);
    c[f.side] = clamp(offsetH, half[f.side]);
    const [axis, dir] = f.normal;
    c[axis] = dir * (half[axis] + r);
    return new Mesh({ name: 'Koule', smooth: true, ...uvSphere(r, [c.x, c.y, c.z]) });
  },
};
