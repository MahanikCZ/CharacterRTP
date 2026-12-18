// Stavba obličeje běží ve Web Workeru: u variant lebky trvá pár sekund
// a aplikace by jinak zamrzla.
import { buildFace } from './face.js';

self.onmessage = (e) => {
  const { key, G, opts } = e.data;
  try {
    self.postMessage({ key, face: buildFace(G, opts) });
  } catch (err) {
    self.postMessage({ key, error: String(err?.message ?? err) });
  }
};
