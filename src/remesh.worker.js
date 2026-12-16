// Retopologie běží ve Web Workeru, aby aplikace během výpočtu nezamrzla.
import { remesh } from './remesh.js';

self.onmessage = (e) => {
  const { id, shapes, opts } = e.data;
  try {
    const r = remesh(shapes, opts, (text, p) => self.postMessage({ id, type: 'progress', text, p }));
    self.postMessage({ id, type: 'done', ...r }, [r.positions.buffer, r.normals.buffer, r.quads.buffer]);
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err?.message ?? err) });
  }
};
