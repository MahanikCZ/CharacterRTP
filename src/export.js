import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

/**
 * Připraví čistou scénu jen s částmi postavy (bez mřížky, os a hran).
 * Každá část (Hlava, Panev, Loket_L, …) je samostatný objekt, v Godotu i Blenderu
 * se zobrazí jako samostatný uzel. Jednotky: 1 = 1 metr, osa Y nahoru.
 */
function exportScene(parts, name) {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.name = name;
  const material = new THREE.MeshStandardMaterial({ name: 'Material', color: 0xb8bec9, roughness: 0.6 });
  // Kostra (postava s kůží): jedna sdílená pro všechny díly s part.skin.
  let skeleton = null;
  const skinned = parts.find((p) => p.skin);
  if (skinned) {
    const defs = skinned.skin.bones;
    const bones = defs.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
    defs.forEach((b, i) => {
      const ph = b.parent >= 0 ? defs[b.parent].head : [0, 0, 0];
      bones[i].position.set(b.head[0] - ph[0], b.head[1] - ph[1], b.head[2] - ph[2]);
      (b.parent >= 0 ? bones[b.parent] : root).add(bones[i]);
    });
    root.updateMatrixWorld(true);
    skeleton = new THREE.Skeleton(bones);
  }
  for (const part of parts) {
    const geo = part.toBufferGeometry();
    // Vrcholy zdvojené na švech UV: atributy po vrcholech se přeskládají.
    const sm = part.uv ? part.splitMap : null;
    const remap = (arr, dim, Ctor) => {
      if (!sm) return arr;
      const out = new Ctor(sm.length * dim);
      for (let i = 0; i < sm.length; i++) for (let c = 0; c < dim; c++) out[i * dim + c] = arr[sm[i] * dim + c];
      return out;
    };
    // Tvary mimiky (shape keys / blend shapes v Godotu): posuny vrcholů dílu.
    if (part.morphs?.length) {
      geo.morphAttributes.position = part.morphs.map((m) => { const a = new THREE.Float32BufferAttribute(remap(m.delta, 3, Float32Array), 3); a.name = m.name; return a; });
      geo.morphTargetsRelative = true;
    }
    let mat = part.color ? new THREE.MeshStandardMaterial({ name: `Material_${part.name}`, color: new THREE.Color(...part.color), roughness: 0.6 }) : material;
    // kůže: dva materiály (tělo, hlava), každý s vlastní texturou podle UV
    if (part.skinMats) mat = part.skinMats;
    else if (part.uv && part.matNames) mat = part.matNames.map((n) => new THREE.MeshStandardMaterial({ name: n, color: new THREE.Color(...(part.color ?? [0.8, 0.6, 0.5])), roughness: 0.55 }));
    let obj;
    if (part.skin && skeleton) {
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(remap(part.skin.index, 4, Uint16Array), 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(remap(part.skin.weight, 4, Float32Array), 4));
      obj = new THREE.SkinnedMesh(geo, mat);
    } else obj = new THREE.Mesh(geo, mat);
    obj.name = part.name;
    if (part.morphs?.length) obj.updateMorphTargets();
    if (part.pivot) {
      // díl s vlastním středem otáčení (oko): uzel ve středu, síť posunutá k němu
      let grp = root.getObjectByName(part.pivot.name);
      if (!grp) { grp = new THREE.Group(); grp.name = part.pivot.name; grp.position.set(...part.pivot.center); root.add(grp); }
      geo.translate(-part.pivot.center[0], -part.pivot.center[1], -part.pivot.center[2]);
      grp.add(obj);
    } else root.add(obj);
    if (obj.isSkinnedMesh) { obj.updateMatrixWorld(true); obj.bind(skeleton, obj.matrixWorld); }
  }
  scene.add(root);
  return scene;
}

export async function toGLB(parts, name) {
  const data = await new GLTFExporter().parseAsync(exportScene(parts, name), { binary: true });
  return new Uint8Array(data);
}

export async function toGLTF(parts, name) {
  const json = await new GLTFExporter().parseAsync(exportScene(parts, name), { binary: false });
  return new TextEncoder().encode(JSON.stringify(json, null, 2));
}

/**
 * OBJ píšeme sami: zachová přesně síť z editoru (čtyřúhelníky zůstanou
 * čtyřúhelníky), každá část je samostatný objekt a má správné normály
 * (kvádr ostré hrany, koule hladká).
 */
export function toOBJ(parts) {
  const r = (n) => +n.toFixed(6);
  const lines = ['# Character RTP – export OBJ (jednotky: metry, osa Y nahoru)'];
  let vOffset = 0, nOffset = 0;
  for (const m of parts) {
    lines.push(`o ${m.name}`);
    lines.push(...m.vertices.map((v) => `v ${v.map(r).join(' ')}`));
    if (m.smooth) {
      lines.push(...m.vertexNormals().map((n) => `vn ${n.map(r).join(' ')}`));
      lines.push('s 1');
      lines.push(...m.faces.map((f) => `f ${f.map((i) => `${i + 1 + vOffset}//${i + 1 + nOffset}`).join(' ')}`));
      nOffset += m.vertices.length;
    } else {
      lines.push(...m.faces.map((f) => `vn ${m.faceNormal(f).map(r).join(' ')}`));
      lines.push('s off');
      lines.push(...m.faces.map((f, k) => `f ${f.map((i) => `${i + 1 + vOffset}//${k + 1 + nOffset}`).join(' ')}`));
      nOffset += m.faces.length;
    }
    vOffset += m.vertices.length;
  }
  lines.push('');
  return new TextEncoder().encode(lines.join('\n'));
}
