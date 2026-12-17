import fs from 'fs';
import { mhModel } from './head.mjs';
import { faceHeightmap, sample } from './xfer.mjs';
const { V, groups } = mhModel([['/tmp/mh/caucasian-male-young.target', 1]]);
const P = V.map((p) => p.map((v) => v * 100));
const Q = groups.body;
const eyeIds = [...new Set(groups['helper-l-eye'].flat())];
const eye = [0, 1, 2].map((k) => eyeIds.reduce((s, i) => s + P[i][k], 0) / eyeIds.length);
const hm = faceHeightmap(P, Q, eye[1], eye[2]);
const body = [...new Set(Q.flat())];
const near = (x, y) => { const z = sample(hm, x, y); let best = -1, bd = 1e9; for (const i of body) { const d = Math.hypot(P[i][0] - x, P[i][1] - y, P[i][2] - z); if (d < bd) { bd = d; best = i; } } return [best, bd]; };
const L = hm.lm, out = {};
for (const k of ['prn', 'sn', 'st', 'chL', 'alL']) { out[k] = near(...L[k]); }
// mirror R
for (const [l, r] of [['chL', 'chR'], ['alL', 'alR']]) { const p = P[out[l][0]]; let best = -1, bd = 1e9; for (const i of body) { const d = Math.hypot(P[i][0] + p[0], P[i][1] - p[1], P[i][2] - p[2]); if (d < bd) { bd = d; best = i; } } out[r] = [best, bd]; }
console.log(JSON.stringify(L.chL), JSON.stringify(L.alL), JSON.stringify(out));
for (const [k, [i]] of Object.entries(out)) console.log(k, i, P[i].map((v) => v.toFixed(1)).join(','));
fs.writeFileSync('/tmp/mhw/lmids.json', JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v[0]]))));
