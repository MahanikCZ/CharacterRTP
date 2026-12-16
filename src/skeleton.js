import * as THREE from 'three';
import { box, cylinder, ellipsoid, sphere, loftBone, sdfPart } from './primitives.js';
import { TIBIA } from './bones/tibia.js';
import { buildSpine, SPINE_PROFILES } from './bones/spine.js';
import { FEMUR_PROFILES, femurBounds } from './bones/femur.js';
import { pelvisLandmarks, pelvisBounds } from './bones/pelvis.js';
import { FIBULA, fibulaBounds, patellaBounds, meniscusBounds } from './bones/knee.js';
import { PRESETS, SHARED } from './anatomy.js';

/**
 * Sestaví kostru postavy z primitiv (koule, válce, kvádry, elipsoid).
 *
 * Souřadnice: počátek mezi chodidly na zemi, osa Y nahoru, postava se dívá
 * ve směru +Z, její levá strana je +X. Jednotky jsou metry.
 * Názvy částí končí _L (levá) nebo _R (pravá), jak to čekají Godot i Blender.
 *
 * @param presetId 'male' | 'female' | 'child6'
 * @param pose 'T' | 'A'
 * @param v hodnoty posuvníků (poměry k výšce, viz anatomy.js)
 * @param opts { tibia: 'organic' | 'cylinder' } tvar kostí nohou a pánve (procedurální, nebo primitiva)
 */
export function buildSkeleton(presetId, pose, v, opts = {}) {
  const P = PRESETS[presetId];
  const fx = P.fixed;
  const H = v.heightCm / 100;
  const js = v.jointScale;
  const parts = [];
  const vec = (x, y, z) => new THREE.Vector3(x, y, z);
  const ball = (name, p, r) => parts.push(sphere(name, p, r * js));
  const bone = (name, a, b, r) => parts.push(cylinder(name, a, b, r * js));
  const zBody = 0.01 * H; // rovina kloubů končetin, kousek před páteří

  // ---------- Výšky hlavních bodů ----------
  const ankleY = fx.ankleHeight * H;
  const hipY = v.hipHeight * H;
  const thigh = (hipY - ankleY) / (1 + v.shinThighRatio);
  const kneeY = ankleY + thigh * v.shinThighRatio;
  const chinY = H - v.head * H;

  // ---------- Páteř: kotevní body pro obratle ----------
  // Páteř vyplní prostor mezi pánví a hlavou, takže výška postavy vždy sedí.
  const top = chinY + fx.chinBelowSkullBase * H;
  const bottom = hipY + (fx.spineBottom - P.values.hipHeight) * H;
  const spineLen = Math.max(0.1 * H, top - bottom);
  const spineY = [top];
  SHARED.spineSegmentShares.forEach((s, i) => spineY.push(spineY[i] - s * spineLen));
  // Obratle a ploténky (7 krčních, 12 hrudních, 5 bederních, kost křížová),
  // prohnuté do S. Kotvy: spodina lebky (horní okraj C1) a horní plocha S1.
  const mm2m = H / 1755; // tvar obratlů v mm je pro muže 175,5 cm
  const spine = buildSpine({ top: spineY[0], l5: spineY[6] }, mm2m, 0, SPINE_PROFILES[presetId] ?? SPINE_PROFILES.male);
  parts.push(...spine);

  // ---------- Hlava (elipsoid) ----------
  ellipsoidPart('Hlava', vec(0, H - (v.head * H) / 2, zBody + 0.2 * v.headLength * H),
    [(v.headWidth * H) / 2, (v.head * H) / 2, (v.headLength * H) / 2]);
  function ellipsoidPart(name, c, radii) { parts.push(ellipsoid(name, c, radii, 32)); }

  // ---------- Hrudní koš (kvádr) ----------
  const notchY = spineY[2] - 0.007 * H; // jamka hrudní kosti = horní okraj hrudníku
  const cw = v.chestWidth * H, ch = v.chestHeight * H, cd = v.chestDepth * H;
  // Hrudní páteř je kvůli kyfóze vzadu; leží v zadní čtvrtině hrudníku (u Th7).
  const chestZ = spine.th7.z + 0.25 * cd;
  parts.push(box('Hrudni_kos', vec(0, notchY - ch / 2, chestZ), [cw / 2, ch / 2, cd / 2]));

  // ---------- Ňadra (jen žena) ----------
  if (presetId === 'female' && v.breastDiameter) {
    for (const s of [1, -1]) {
      parts.push(sphere(`Prso_${s > 0 ? 'L' : 'R'}`,
        vec((s * v.nippleSpan * H) / 2, notchY - v.notchToNipple * H, chestZ + cd / 2), (v.breastDiameter * H) / 2));
    }
  }

  // ---------- Pánev ----------
  const organic = opts.tibia !== 'cylinder';
  const hipZ = zBody;
  // Stehenní kost: šablona v mm (hlavice v počátku, kolenní štěrbina o L níž).
  const thighLen = hipY - kneeY;
  const femP = FEMUR_PROFILES[presetId] ?? FEMUR_PROFILES.male;
  const femScale = thighLen / femP.L; // metry na mm šablony
  if (organic) {
    // Pánevní kosti v mm (měřítko postavy), napojené na kost křížovou páteře.
    const O = [0, hipY, hipZ];
    const toLocal = (w) => [(w[0] - O[0]) / mm2m, (w[1] - O[1]) / mm2m, (w[2] - O[2]) / mm2m];
    const lm = pelvisLandmarks({
      hx: (v.hipJointSpan * H) / 2 / mm2m,
      cw: (v.pelvisWidth * H) / 2 / mm2m,
      hr: (femP.hr * femScale) / mm2m,
      sac: (x, y, z) => toLocal(spine.sacrumToWorld(x, y, z)),
      fem: presetId === 'female' ? 1 : 0,
      height: v.pelvisHeight / PRESETS.male.values.pelvisHeight,
    });
    parts.push(sdfPart('Panev', 'pelvis', O, mm2m, lm, pelvisBounds(lm)));
  } else {
    const ph = v.pelvisHeight * H;
    const pelvisBottom = hipY - 0.32 * ph;
    parts.push(box('Panev', vec(0, pelvisBottom + ph / 2, zBody), [(v.pelvisWidth * H) / 2, ph / 2, (v.pelvisDepth * H) / 2]));
  }

  // ---------- Ruce ----------
  const shoulderSpan = v.shoulderWidth * H * (fx.shoulderJointSpan / P.values.shoulderWidth);
  const shoulderY = spineY[2] - 0.012 * H;
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    const angle = pose === 'A' ? -s * (Math.PI / 4) : 0; // A-pose: paže 45° dolů
    const Z = vec(0, 0, 1);
    const u = vec(s, 0, 0).applyAxisAngle(Z, angle); // směr paže
    const n = vec(0, -1, 0).applyAxisAngle(Z, angle); // dlaň míří dolů (k zemi)
    const w = vec(0, 0, 1); // strana palce míří dopředu

    const shoulder = vec((s * shoulderSpan) / 2, shoulderY, zBody);
    const elbow = shoulder.clone().addScaledVector(u, v.upperArm * H);
    const wrist = elbow.clone().addScaledVector(u, v.forearm * H);
    const rS = 0.025 * H, rE = 0.020 * H, rW = 0.015 * H;

    bone(`Klicni_kost_${side}`, vec(s * 0.012 * H, notchY, chestZ + cd / 2 - 0.01 * H), shoulder, 0.006 * H);
    ball(`Rameno_${side}`, shoulder, rS);
    bone(`Pazni_kost_${side}`, shoulder, elbow, 0.5 * (rS + rE) / 2);
    ball(`Loket_${side}`, elbow, rE);
    bone(`Predlokti_${side}`, elbow, wrist, 0.5 * (rE + rW) / 2);
    ball(`Zapesti_${side}`, wrist, rW);

    // Ruka: dlaň (kvádr) a 5 prstů. Délky prstů jsou poměry k délce ruky R.
    const R = v.hand * H;
    const f = v.middleFinger / 0.51; // délka prstů vůči výchozí
    const at = (along, across, normal = 0) =>
      wrist.clone().addScaledVector(u, along * R).addScaledVector(w, across * R).addScaledVector(n, normal * R);
    const palmA = 0.04, palmB = 0.47;
    parts.push(box(`Dlan_${side}`, at((palmA + palmB) / 2, 0),
      [((palmB - palmA) * R) / 2, 0.05 * R, (SHARED.palmWidth * R) / 2],
      [u, n, u.clone().cross(n)]));

    const fingers = [
      ['ukazovak', SHARED.fingers.index, 0.17],
      ['prostrednik', SHARED.fingers.middle, 0.057],
      ['prstenik', SHARED.fingers.ring, -0.057],
      ['malicek', SHARED.fingers.little, -0.17],
    ];
    const jointR = [0.05, 0.045, 0.038].map((r) => r * R);
    for (const [name, [meta, ...phal], across] of fingers) {
      let p = at(SHARED.handCarpus + meta, across);
      ['MCP', 'PIP', 'DIP'].forEach((j, i) => {
        ball(`Prst_${name}_${side}_kloub_${j}`, p, jointR[i]);
        const next = p.clone().addScaledVector(u, phal[i] * f * R);
        bone(`Prst_${name}_${side}_clanek_${i + 1}`, p, next, 0.8 * (jointR[i + 1] ?? jointR[i]));
        p = next;
      });
    }
    // Palec: vychází z boku zápěstí a míří asi 35° od osy ruky.
    const [tMeta, tProx, tDist] = SHARED.fingers.thumb;
    const dt = u.clone().multiplyScalar(Math.cos(0.61)).addScaledVector(w, Math.sin(0.61)).addScaledVector(n, 0.25).normalize();
    const cmc = at(0.08, 0.16, 0.02);
    const tMcp = cmc.clone().addScaledVector(dt, tMeta * R);
    const tIp = tMcp.clone().addScaledVector(dt, tProx * f * R);
    const tTip = tIp.clone().addScaledVector(dt, tDist * f * R);
    ball(`Prst_palec_${side}_kloub_CMC`, cmc, jointR[0]);
    bone(`Prst_palec_${side}_zaprstni_kost`, cmc, tMcp, 0.8 * jointR[0]);
    ball(`Prst_palec_${side}_kloub_MCP`, tMcp, jointR[0]);
    bone(`Prst_palec_${side}_clanek_1`, tMcp, tIp, 0.8 * jointR[1]);
    ball(`Prst_palec_${side}_kloub_IP`, tIp, jointR[1]);
    bone(`Prst_palec_${side}_clanek_2`, tIp, tTip, 0.8 * jointR[2]);
  }

  // ---------- Nohy ----------
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    const x = (s * v.hipJointSpan * H) / 2;
    const hip = vec(x, hipY, zBody), knee = vec(x, kneeY, zBody), ankle = vec(x, ankleY, zBody);
    const rH = 0.025 * H, rK = 0.020 * H, rA = 0.015 * H;
    if (organic) {
      // Stehenní kost s hlavicí v kyčelní jamce a kondyly na kolenní štěrbině.
      const fp = { ...femP, side: s };
      parts.push(sdfPart(`Stehenni_kost_${side}`, 'femur', [x, hipY, zBody], femScale, fp, femurBounds(fp)));
      // Kolenní kloub: čéška před žlábkem stehenní kosti a menisky na holenní kosti.
      const pat = { w: 22, h: 23, t: 11 };
      parts.push(sdfPart(`Cecka_${side}`, 'patella', [x + s * 2 * femScale, kneeY + 38 * femScale, zBody + 34 * femScale],
        femScale, pat, patellaBounds(pat)));
      const men = { side: s, cx: femP.bic * 0.52, R: 14, wid: 9, h: 6 };
      parts.push(sdfPart(`Menisky_${side}`, 'meniscus', [x, kneeY, zBody], femScale, men, meniscusBounds(men)));
      // Lýtková kost na zevní straně bérce (šablona pro bérec 423 mm).
      const fib = { ...FIBULA, side: s };
      parts.push(sdfPart(`Lytkova_kost_${side}`, 'fibula', [x, kneeY, zBody], (kneeY - ankleY) / FIBULA.L, fib, fibulaBounds(fib)));
    } else {
      ball(`Kycel_${side}`, hip, rH);
      bone(`Stehenni_kost_${side}`, hip, knee, 0.5 * (rH + rK) / 2);
      ball(`Koleno_${side}`, knee, rK);
    }
    if (opts.tibia === 'cylinder') bone(`Berec_${side}`, knee, ankle, 0.5 * (rK + rA) / 2);
    else parts.push(loftBone(`Holenni_kost_${side}`, knee, ankle, s, TIBIA, js));
    ball(`Kotnik_${side}`, ankle, rA);

    // Chodidlo: nárt (kvádr) od paty ke kloubům prstů, pak 5 prstů.
    const CH = v.foot * H;
    const heelZ = zBody - SHARED.ankleFromHeel * CH;
    const archEnd = 0.72; // nárt končí u kloubu palce, prsty z něj vystupují
    const archTop = Math.max(0.02 * H, ankleY - 0.4 * rA * js);
    parts.push(box(`Nart_${side}`, vec(x, archTop / 2, heelZ + (archEnd * CH) / 2),
      [(SHARED.footWidth * CH) / 2, archTop / 2, (archEnd * CH) / 2]));

    const toeNames = ['palec', 'druhy', 'treti', 'ctvrty', 'malicek'];
    const across = [-0.15, -0.07, 0, 0.065, 0.13]; // od palce (uvnitř) ven
    const tf = v.bigToe / 0.24;
    SHARED.toes.forEach((lens, i) => {
      const rMtp = (i === 0 ? 0.045 : 0.03) * CH;
      const radii = [rMtp, 0.8 * rMtp, 0.65 * rMtp];
      const joints = lens.length === 2 ? ['MTP', 'IP'] : ['MTP', 'PIP', 'DIP'];
      let p = vec(x + s * across[i] * CH, rMtp * js, heelZ + SHARED.mtpFromHeel[i] * CH);
      lens.forEach((len, k) => {
        ball(`Prst_nohy_${toeNames[i]}_${side}_kloub_${joints[k]}`, p, radii[k]);
        const next = p.clone().add(vec(0, 0, len * tf * CH));
        bone(`Prst_nohy_${toeNames[i]}_${side}_clanek_${k + 1}`, p, next, 0.8 * (radii[k + 1] ?? radii[k]));
        p = next;
      });
    });
  }

  return parts;
}
