import fs from 'fs';
import { loadObj } from './load.mjs';
export function loadTarget(file) {
  const out = [];
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { if (!l || l[0] === '#') continue; const a = l.trim().split(/\s+/).map(Number); if (a.length === 4) out.push(a); }
  return out;
}
export function mhModel(targets) {
  const { V, groups } = loadObj('/tmp/mh/base.obj');
  for (const [file, w] of targets) for (const [i, dx, dy, dz] of loadTarget(file)) { V[i][0] += w * dx; V[i][1] += w * dy; V[i][2] += w * dz; }
  return { V, groups };
}
