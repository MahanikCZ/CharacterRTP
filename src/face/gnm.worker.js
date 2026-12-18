// Napasování hlavy GNM na lebku a tvary mimiky běží ve Web Workeru.
import { setGnmData, fitGnmHead, expressionDeltaFitted, presetVector, gnmPresetNames, gnmTopology } from './gnm.js';

let ready = null;
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      ready = fetch(m.url).then((r) => { if (!r.ok) throw new Error(`data GNM: ${r.status}`); return r.arrayBuffer(); }).then(setGnmData);
      await ready;
      self.postMessage({ type: 'topology', topology: gnmTopology(), presets: gnmPresetNames() });
      return;
    }
    await ready;
    const head = fitGnmHead(m.G, m.opts);
    const names = gnmPresetNames();
    const morphs = names.map((_, i) => expressionDeltaFitted(presetVector(i), head.xf));
    self.postMessage({ type: 'head', key: m.key, head: { positions: head.positions, xf: head.xf, residual: head.residual, hits: head.hits, eth: head.eth, teethOffset: head.teethOffset, morphs } },
      [head.positions.buffer, ...morphs.map((d) => d.buffer)]);
  } catch (err) {
    self.postMessage({ type: 'error', key: m.key, error: String(err?.message ?? err) });
  }
};
