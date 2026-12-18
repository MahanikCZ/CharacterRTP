import fs from 'fs';
export function loadObj(file) {
  const V = [], groups = {}; let g = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (line.startsWith('v ')) V.push(line.slice(2).trim().split(/\s+/).map(Number));
    else if (line.startsWith('g ')) { g = line.slice(2).trim(); groups[g] ??= []; }
    else if (line.startsWith('f ')) groups[g].push(line.slice(2).trim().split(/\s+/).map((t) => parseInt(t) - 1));
  }
  return { V, groups };
}
