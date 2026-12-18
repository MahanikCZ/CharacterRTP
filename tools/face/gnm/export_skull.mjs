// Export skull mesh, tissue pegs and feature targets for GNM fitting.
// usage: node export_skull.mjs '{"sex":1,"age":30,"bmi":23,"pop":"eu"}' out.json
import fs from 'fs';
const repo = new URL('../../../', import.meta.url).pathname;
const { placePegs, featureRules } = await import(repo + 'src/face/face.js');
const { setSkullData, skullGeometry } = await import(repo + 'src/bones/skull.js');
const buf = fs.readFileSync(repo + 'src/assets/skull.bin');
setSkullData(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), JSON.parse(fs.readFileSync(repo + 'src/assets/skull_landmarks.json')));
const o = JSON.parse(process.argv[2] || '{}');
const sex = o.sex ?? 1, age = o.age ?? 30, bmi = o.bmi ?? 23;
const G = skullGeometry({ sex, age: Math.max(age, 30), pop: o.pop ?? 'eu', indiv: {}, shape: {} });
const pegs = placePegs(G, sex, age, bmi), F = featureRules(G, pegs, sex, age, bmi);
const parts = [];
for (const [k, m] of Object.entries(G)) {
  if (!m || !m.pos || !(m.idx || m.index)) continue;
  parts.push({ name: k, pos: Array.from(m.pos, (v) => +v.toFixed(2)), index: Array.from(m.idx || m.index) });
}
const out = {
  parts, lm: G.lm,
  pegs: pegs.map((p) => ({ id: p.id, side: p.side, base: p.base, dir: p.dir, t: p.t, tip: p.tip })),
  F: { eyes: F.eyes.map((e) => ({ E: e.E, r: e.r, en: e.en, ex: e.ex, up: e.up, lo: e.lo })), nose: { prn: F.nose.prn, sn: F.nose.sn, alarHalf: F.nose.alarHalf, alarY: F.nose.alarY, alarZ: F.nose.alarZ }, mouth: F.mouth, incisal: F.incisal, size: F.size },
};
fs.writeFileSync(process.argv[3] || '/tmp/skull_fit.json', JSON.stringify(out));
console.log(Object.keys(G), parts.map((p) => p.name + ':' + p.pos.length / 3), 'pegs', pegs.length);
