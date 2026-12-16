import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

/**
 * Připraví čistou scénu jen s modelem postavy (bez mřížky, os a hran),
 * aby export obsahoval jen to, co patří do hry. Jednotky: 1 = 1 metr, osa Y nahoru.
 */
function exportScene(mesh, name) {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial({ name: 'Material', color: 0xb8bec9, roughness: 0.6 });
  const obj = new THREE.Mesh(mesh.toBufferGeometry(), material);
  obj.name = name;
  scene.add(obj);
  return scene;
}

export async function toGLB(mesh, name) {
  const data = await new GLTFExporter().parseAsync(exportScene(mesh, name), { binary: true });
  return new Uint8Array(data);
}

export async function toGLTF(mesh, name) {
  const json = await new GLTFExporter().parseAsync(exportScene(mesh, name), { binary: false });
  return new TextEncoder().encode(JSON.stringify(json, null, 2));
}

/**
 * OBJ píšeme sami: zachová přesně síť z editoru (u kvádru 8 vrcholů a 6
 * čtyřúhelníkových ploch), takže v Blenderu uvidíš stejnou topologii.
 */
export function toOBJ(mesh, name) {
  const r = (n) => +n.toFixed(6);
  const lines = [
    '# Character RTP – export OBJ (jednotky: metry, osa Y nahoru)',
    `o ${name}`,
    ...mesh.vertices.map((v) => `v ${v.map(r).join(' ')}`),
    's off',
    ...mesh.faces.map((f) => `f ${f.map((i) => i + 1).join(' ')}`),
    '',
  ];
  return new TextEncoder().encode(lines.join('\n'));
}
