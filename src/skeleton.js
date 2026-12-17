import * as THREE from 'three';
import { box, cylinder, ellipsoid, sphere, loftBone, sdfPart, tube } from './primitives.js';
import { TIBIA } from './bones/tibia.js';
import { buildSpine, SPINE_PROFILES } from './bones/spine.js';
import { FEMUR_PROFILES, femurBounds } from './bones/femur.js';
import { pelvisLandmarks, pelvisBounds } from './bones/pelvis.js';
import { FIBULA, fibulaBounds, patellaBounds, meniscusBounds } from './bones/knee.js';
import { buildThorax, RIB_PROFILES } from './bones/thorax.js';
import { scapulaBounds, humerusBounds } from './bones/shoulder.js';
import { vertebraParams } from './bones/vertebra.js';
import { skullReady, skullParts, skullMetrics } from './bones/skull.js';
import { FOREARM_L, FOOT_L, HAND_L, ulnaBounds, radiusBounds, carpusBounds, tarsusBounds } from './bones/distal.js';

// Pažní kost (mm šablony): délka od středu hlavice k lokti a poloměr hlavice.
// Ženy mají hlavici menší (asi 41 mm proti 46 mm průměru), dítě relativně větší.
const HUMERUS_PROFILES = {
  male: { L: 316, hr: 23 },
  female: { L: 316, hr: 21 },
  child6: { L: 316, hr: 24 },
};
// Velikost lopatky vůči postavě (žena o něco menší).
const SCAPULA_SCALE = { male: 0.92, female: 0.85, child6: 0.92 };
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
/**
 * Varianta lebky z parametrů postavy: pohlaví, věk, populace a individuální
 * násobky. Šířka a délka hlavy mění šířku a délku mozkovny (proti výchozí hodnotě presetu).
 */
export function skullVariantFor(presetId, v, pop = 'eu') {
  const d = PRESETS[presetId]?.values ?? PRESETS.male.values;
  const r = (x) => Math.round(x * 1e4) / 1e4;
  return {
    sex: r(v.skullSex ?? d.skullSex ?? 1), age: r(v.skullAge ?? d.skullAge ?? 25), pop,
    indiv: {
      XCB: r((v.headWidth ?? d.headWidth) / d.headWidth), GOL: r((v.headLength ?? d.headLength) / d.headLength),
      ZYB: r(v.faceWidth ?? 1), NPH: r(v.faceHeight ?? 1), NLB: r(v.noseWidth ?? 1), GOG: r(v.jawWidth ?? 1),
    },
    shape: { brow: r(v.browMm ?? 0), chin: r(v.chinMm ?? 0), jaw: r(v.jawMm ?? 0) },
  };
}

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
  // Lebka (je-li načtená): měřítko a výška. Páteř pak sahá až pod velký
  // týlní otvor (horní okraj C1 asi 10 mm pod basionem, hrot zubu C2 těsně pod ním), krk má správnou délku.
  const withSkull = opts.tibia !== 'cylinder' && skullReady();
  const skullVariant = skullVariantFor(presetId, v, opts.skullPop);
  let skull = null;
  if (withSkull) {
    const sm = skullMetrics(skullVariant);
    // Výška lebky (temeno – brada) je asi 95 % výšky hlavy, zbytek jsou měkké tkáně.
    const s = (0.955 * v.head * H) / sm.height; // metry na mm modelu
    const cy = H - 0.0045 * (H / 1.755) - sm.top * s;
    skull = { sm, s, cy, basionY: cy + sm.basionY * s };
  }
  const spineTop = skull ? skull.basionY - 10 * mm2m : spineY[0];
  const spine = buildSpine({ top: spineTop, l5: spineY[6] }, mm2m, 0, SPINE_PROFILES[presetId] ?? SPINE_PROFILES.male);
  parts.push(...spine);

  // ---------- Hlava ----------
  if (skull) {
    // Lebka s dolní čelistí ze skutečného modelu; velký týlní otvor leží nad nosičem (C1).
    const c1 = spine.vertToWorld(0, 0, 0, 0);
    parts.push(...skullParts({ c: [0, skull.cy, c1[2] - skull.sm.fmZ * skull.s], s: skull.s, jaw: opts.jaw ?? 0, variant: skullVariant }));
  } else {
    ellipsoidPart('Hlava', vec(0, H - (v.head * H) / 2, zBody + 0.2 * v.headLength * H),
      [(v.headWidth * H) / 2, (v.head * H) / 2, (v.headLength * H) / 2]);
  }
  function ellipsoidPart(name, c, radii) { parts.push(ellipsoid(name, c, radii, 32)); }

  // ---------- Hrudní koš (kvádr) ----------
  const notchY = spineY[2] - 0.007 * H; // jamka hrudní kosti = horní okraj hrudníku
  const cw = v.chestWidth * H, ch = v.chestHeight * H, cd = v.chestDepth * H;
  // Hrudní páteř je kvůli kyfóze vzadu; leží v zadní čtvrtině hrudníku (u Th7).
  const chestZ = spine.th7.z + 0.25 * cd;
  const organic = opts.tibia !== 'cylinder';
  let thorax = null;
  if (organic) {
    // Hrudní koš: žebra, chrupavky a hrudní kost napojené na hrudní obratle.
    thorax = buildThorax({
      spine, mm2m, notchY, zF: chestZ + 0.35 * cd, halfWidth: 0.95 * (cw / 2),
      profile: RIB_PROFILES[presetId] ?? RIB_PROFILES.male,
    });
    parts.push(...thorax.parts);
  } else {
    parts.push(box('Hrudni_kos', vec(0, notchY - ch / 2, chestZ), [cw / 2, ch / 2, cd / 2]));
  }

  // ---------- Ňadra (jen žena) ----------
  if (presetId === 'female' && v.breastDiameter) {
    for (const s of [1, -1]) {
      parts.push(sphere(`Prso_${s > 0 ? 'L' : 'R'}`,
        vec((s * v.nippleSpan * H) / 2, notchY - v.notchToNipple * H, chestZ + cd / 2), (v.breastDiameter * H) / 2));
    }
  }

  // ---------- Pánev ----------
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

    // Ramenní kloub: u procedurálních kostí v rovině těl hrudních obratlů
    // (lopatka leží na zadní straně hrudníku), jinak v rovině kloubů končetin.
    const shoulderZ = organic ? spine.vertToWorld(9, 0, 0, 0)[2] + 0.02 * H : zBody;
    const shoulder = vec((s * shoulderSpan) / 2, shoulderY, shoulderZ);
    const elbow = shoulder.clone().addScaledVector(u, v.upperArm * H);
    const wrist = elbow.clone().addScaledVector(u, v.forearm * H);
    const rS = 0.025 * H, rE = 0.020 * H, rW = 0.015 * H;

    if (organic) {
      // Ramenní kloub: hlavice pažní kosti v kloubní jamce lopatky.
      const hp = HUMERUS_PROFILES[presetId] ?? HUMERUS_PROFILES.male;
      const L = v.upperArm * H, hScale = L / hp.L; // metry na mm šablony
      const ex = n.clone().multiplyScalar(-s), ey = u.clone().multiplyScalar(-1);
      const hum = { ...hp, side: s };
      parts.push(sdfPart(`Pazni_kost_${side}`, 'humerus', shoulder.toArray(), hScale, hum, humerusBounds(hum),
        { ex: ex.toArray(), ey: ey.toArray(), ez: [0, 0, 1] }));
      // Lopatka: jamka kousek dovnitř od hlavice, vnitřní okraj na zadní straně žeber.
      const sk = (SCAPULA_SCALE[presetId] ?? 1);
      const G = [shoulder.x - s * (hp.hr * hScale + 0.002 * H / 1.755), shoulder.y, shoulder.z];
      const p = vertebraParams(9);
      const ribBack = spine.vertToWorld(9, s * p.tx, 0, -p.bd - p.pl - 14)[2] - 0.012 * H;
      const dz = Math.max(30, (G[2] - ribBack) / (mm2m * sk));
      const scp = { side: s, k: sk, dz: +dz.toFixed(1) };
      parts.push(sdfPart(`Lopatka_${side}`, 'scapula', G, mm2m, scp, scapulaBounds(scp)));
      // Klíční kost (tvar S): od rukojeti hrudní kosti k nadpažku lopatky.
      const sc = (q) => [G[0] + s * q[0] * sk * mm2m, G[1] + q[1] * sk * mm2m, G[2] + q[2] * sk * (dz / 60) * mm2m];
      const AC = sc([18, 40, -6]);
      const SC = thorax.sternumToWorld(s * (thorax.sternum.mw + 4), -4, 2);
      const lerp = (t, fwd, up) => [SC[0] + (AC[0] - SC[0]) * t, SC[1] + (AC[1] - SC[1]) * t + up * mm2m, SC[2] + (AC[2] - SC[2]) * t + fwd * mm2m];
      parts.push(tube(`Klicni_kost_${side}`, [SC, lerp(0.3, 12, 4), lerp(0.62, 6, 6), lerp(0.85, -5, 5), AC],
        [10, 7, 6, 6.5, 7.5].map((r) => r * mm2m * sk)));
    } else {
      bone(`Klicni_kost_${side}`, vec(s * 0.012 * H, notchY, chestZ + cd / 2 - 0.01 * H), shoulder, 0.006 * H);
      ball(`Rameno_${side}`, shoulder, rS);
      bone(`Pazni_kost_${side}`, shoulder, elbow, 0.5 * (rS + rE) / 2);
    }
    if (organic) {
      // Loketní kloub: loketní kost obemyká kladku, vřetenní kost leží pod hlavičkou
      // pažní kosti. Předloktí je v pronaci (dlaň dolů), kosti se kříží.
      const fk = (v.forearm * H) / FOREARM_L; // metry na mm šablony
      const ex = n.clone().multiplyScalar(-s).toArray(), ey = u.clone().multiplyScalar(-1).toArray();
      const rot = { ex, ey, ez: [0, 0, 1] };
      const fp = { side: s };
      parts.push(sdfPart(`Loketni_kost_${side}`, 'ulna', elbow.toArray(), fk, fp, ulnaBounds(fp), rot));
      parts.push(sdfPart(`Vretenni_kost_${side}`, 'radius', elbow.toArray(), fk, fp, radiusBounds(fp), rot));
      // Zápěstí: 8 kůstek jako jeden blok.
      const hk = (v.hand * H) / HAND_L;
      parts.push(sdfPart(`Zapestni_kosti_${side}`, 'carpus', wrist.toArray(), hk, fp, carpusBounds(fp), rot));
      organicHand(side, s, wrist, u, n, w, hk);
    } else {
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
    if (organic) {
      organicFoot(side, s, ankle, v.foot * H);
    } else {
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
  }


  // ---------- Ruka z jednotlivých kostí (procedurální režim) ----------
  // Šablona v mm pro ruku dlouhou 190 mm: záprstní kosti a články prstů jsou
  // trubky s rozšířenou bází a hlavičkou; báze článku lehce obepíná hlavičku předchozí kosti.
  function bonePts(A, B, up, bow, rb, rs, rh, k) {
    const at = (t) => [0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t + up[i] * bow * k);
    return [[A, at(0.3), at(0.7), B], [rb, rs, rs * 1.03, rh].map((r) => r * k)];
  }
  function addv(p, d, t) { return [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]; }
  function unit(d) { const l = Math.hypot(...d) || 1; return d.map((x) => x / l); }
  function digit(prefix, side, k, start, dir, up, lens, radii, firstHeadR) {
    // start = kloub u báze (střed hlavičky předchozí kosti), lens = délky článků v mm.
    let p = start, prevR = firstHeadR;
    lens.forEach((len, i) => {
      const [rb, rs, rh] = radii[i];
      const last = i === lens.length - 1;
      const A = addv(p, dir, (prevR + 0.5 + 0.6 * rb) * k); // báze článku obepíná hlavičku předchozí kosti
      const next = addv(p, dir, len * k);
      const B = last ? addv(next, dir, -rh * k) : next;
      const [ctrl, rr] = bonePts(A, B, up, last ? 0 : -0.6, rb, rs, rh, k);
      parts.push(tube(`${prefix}_clanek_${i + 1}_${side}`, ctrl, rr, { step: 0.003, seg: 12 }));
      p = next; prevR = rh;
    });
  }
  function organicHand(side, s, wrist, u, n, w, k) {
    const R0 = HAND_L, f = v.middleFinger / 0.51;
    const U = u.toArray(), W = w.toArray(), D = n.clone().multiplyScalar(-1).toArray(); // D = hřbet ruky
    const at = (along, across, dorsal = 0) => wrist.toArray().map((c, i) => c + (U[i] * along + W[i] * across + D[i] * dorsal) * k);
    const fingers = [
      ['ukazovak', SHARED.fingers.index, 0.17, 1, [6.2, 4.2, 6], 1],
      ['prostrednik', SHARED.fingers.middle, 0.057, 3, [6.5, 4.3, 6.2], 1.05],
      ['prstenik', SHARED.fingers.ring, -0.057, 2, [5.6, 3.7, 5.4], 0.95],
      ['malicek', SHARED.fingers.little, -0.17, 0, [5.4, 3.6, 5], 0.85],
    ];
    const PH = [[5.4, 3.8, 4.4], [4.4, 3.1, 3.6], [3.7, 2.5, 3.0]];
    for (const [name, [meta, ...phal], across, arch, mr, fac] of fingers) {
      const mcp = at((SHARED.handCarpus + meta) * R0, across * R0, arch);
      const base = at(33 + mr[0] * 0.7, 0.62 * across * R0 + 2, arch * 0.5);
      const [ctrl, rr] = bonePts(base, mcp, D, 1.5, ...mr, k);
      parts.push(tube(`Zaprstni_kost_${name}_${side}`, ctrl, rr, { step: 0.003, seg: 12 }));
      digit(`Prst_${name}`, side, k, mcp, U, D, phal.map((l) => l * R0 * f), PH.map((r) => r.map((x) => x * fac)), mr[2]);
    }
    // Palec: záprstní kost z mnohohranné kosti, asi 35° od osy ruky, 2 články.
    const [tMeta, tProx, tDist] = SHARED.fingers.thumb;
    const dt = unit([0, 1, 2].map((i) => U[i] * Math.cos(0.61) + W[i] * Math.sin(0.61) - D[i] * 0.25));
    const cmc = at(27, 25, -4); // kloub na mnohohranné kosti (distální řada zápěstí)
    const tm = [7, 5, 6.5];
    const tMcp = addv(cmc, dt, tMeta * R0 * k);
    const [ctrl, rr] = bonePts(addv(cmc, dt, tm[0] * k), tMcp, D, 1.2, ...tm, k);
    parts.push(tube(`Zaprstni_kost_palec_${side}`, ctrl, rr, { step: 0.003, seg: 12 }));
    digit('Prst_palec', side, k, tMcp, dt, D, [tProx, tDist].map((l) => l * R0 * f), [[6.6, 4.8, 5.4], [5.6, 3.9, 4.6]], tm[2]);
  }

  // ---------- Chodidlo z jednotlivých kostí (procedurální režim) ----------
  // Šablona v mm pro chodidlo 267 mm, počátek ve středu hlezenního kloubu
  // (podlaha asi 84 mm pod ním). Zánártí je jeden blok, nártní kosti a prsty trubky.
  function organicFoot(side, s, ankle, CH) {
    const k = CH / FOOT_L, A0 = ankle.toArray();
    const P = (q) => [A0[0] + s * q[0] * k, A0[1] + q[1] * k, A0[2] + q[2] * k];
    const tp = { side: s };
    parts.push(sdfPart(`Zanartni_kosti_${side}`, 'tarsus', A0, k, tp, tarsusBounds(tp)));
    const names = ['palec', 'druhy', 'treti', 'ctvrty', 'malicek'];
    const floor = -A0[1] / k; // podlaha v mm šablony
    const bases = [[-16, -44, 73], [-4, -41, 70], [8, -44, 69], [17, -54, 62], [25, -60, 58]];
    const across = [-0.15, -0.07, 0, 0.065, 0.13];
    const MT = [[11, 7.5, 9.5], [7, 4.5, 6], [7, 4.5, 6], [7, 4.3, 5.8], [8, 4.3, 5.6]];
    const fac = [1, 0.95, 0.9, 0.85, 0.8];
    const tf = v.bigToe / 0.24;
    SHARED.toes.forEach((lens, i) => {
      const headY = floor + MT[i][2] + (i === 0 ? 3.5 : 4);
      const head = P([across[i] * FOOT_L, headY, (SHARED.mtpFromHeel[i] - SHARED.ankleFromHeel) * FOOT_L]);
      const base = P(bases[i]);
      const dir = unit([0, 1, 2].map((j) => head[j] - base[j]));
      const [ctrl, rr] = bonePts(addv(base, dir, MT[i][0] * 0.6 * k), head, [0, 1, 0], 3, ...MT[i], k);
      parts.push(tube(`Nartni_kost_${names[i]}_${side}`, ctrl, rr, { step: 0.003, seg: 12 }));
      const tdir = unit([0, i === 0 ? -0.04 : -0.07, 1]);
      const radii = i === 0 ? [[8, 6, 7], [7, 5, 6.5]] : [[5, 3.6, 4.2], [4, 3, 3.4], [3.4, 2.5, 3]].map((r) => r.map((x) => x * fac[i]));
      digit(`Prst_nohy_${names[i]}`, side, k, head, tdir, [0, 1, 0], lens.map((l) => l * FOOT_L * tf), radii, MT[i][2]);
    });
  }

  return parts;
}
