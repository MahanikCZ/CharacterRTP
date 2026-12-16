// Jemné sítě obratlů a dalších tvarů z polí v mm. Počítají se na pozadí,
// aby se aplikace při spuštění nezasekla.
import { remesh } from './remesh.js';

self.onmessage = (e) => {
  const { key, shape, cell } = e.data;
  const r = remesh([shape], { cell, blend: 0, smooth: 2 });
  self.postMessage({ key, ...r }, [r.positions.buffer, r.normals.buffer, r.quads.buffer]);
};
