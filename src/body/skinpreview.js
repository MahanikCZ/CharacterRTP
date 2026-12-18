// Náhled map oblastí kůže v editoru: každá oblast jinou barvou na textuře
// (UV hlavy a těla). Mapy vyrábí tools/face/gnm/build_skin_maps.py.
import * as THREE from 'three';
import h1 from '../assets/skin/head_regions_1.png?url';
import h2 from '../assets/skin/head_regions_2.png?url';
import h3 from '../assets/skin/head_regions_3.png?url';
import b1 from '../assets/skin/body_regions_1.png?url';
import b2 from '../assets/skin/body_regions_2.png?url';
import hr from '../assets/skin/hand_regions.png?url';

/** Oblasti a jejich barvy v náhledu (pořadí kanálů R, G, B v souborech). */
export const REGION_LEGEND = [
  ['Nos', '#e63c3c'], ['Tváře', '#3cbe3c'], ['Rty', '#c828aa'], ['Pod očima', '#c88228'], ['Víčka a okolí očí', '#28bec8'],
  ['Čelo a obočí', '#e6d228'], ['Uši', '#3c50e6'], ['Brada', '#9650dc'],
  ['Dvorce bradavek', '#e63c3c'], ['Nehty', '#3cbe3c'], ['Rozkrok', '#c828aa'], ['Lokty a kolena', '#3c50e6'],
];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const C = REGION_LEGEND.map(([, c]) => rgb(c));
const HEAD = [[h1, [C[0], C[1], C[2]]], [h2, [C[3], C[4], C[5]]], [h3, [C[6], C[7], null]]];
const BODY = [[b1, [C[8], C[9], C[10]]], [b2, [C[11], null, null]]];
const HANDS = [[hr, [C[9], null, C[11]]]]; // nehty, hřbet kloubů

const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function colorize(layers, base = [217, 184, 166], N = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d');
  x.fillStyle = `rgb(${base.join(',')})`; x.fillRect(0, 0, N, N);
  const out = x.getImageData(0, 0, N, N);
  for (const [url, cols] of layers) {
    const t = document.createElement('canvas'); t.width = t.height = N;
    const tx = t.getContext('2d'); tx.drawImage(await img(url), 0, 0, N, N);
    const d = tx.getImageData(0, 0, N, N).data;
    for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) {
      const a = (d[4 * i + k] / 255) * 0.85; if (!cols[k] || !a) continue;
      for (let j = 0; j < 3; j++) out.data[4 * i + j] = out.data[4 * i + j] * (1 - a) + cols[k][j] * a;
    }
  }
  x.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
let mats = null, loading = null;
/** Materiály [tělo, hlava, ruce] s barevnými oblastmi; onReady() se zavolá po načtení. */
export function regionMaterials(onReady) {
  if (mats) return mats;
  if (!loading) loading = Promise.all([colorize(BODY), colorize(HEAD), colorize(HANDS)]).then(([tb, th, tr]) => {
    mats = [tb, th, tr].map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
    onReady?.();
  });
  return null;
}
