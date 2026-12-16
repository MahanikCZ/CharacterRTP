// Seznam všech sekcí postavy. Novou sekci stačí vytvořit jako modul
// (podle vzoru box.js) a přidat ji sem.
import global from './global.js';
import box from './box.js';
import sphere from './sphere.js';

export const sections = [global, box, sphere];

/**
 * Sestaví celý model: každá sekce s build() přidá svou část,
 * sekce s transform() (např. Celkové) pak upraví všechny části.
 */
export function buildModel(values) {
  let parts = sections.filter((s) => s.build).map((s) => s.build(values[s.id], values));
  for (const s of sections) if (s.transform) parts = s.transform(parts, values[s.id]);
  return parts;
}
