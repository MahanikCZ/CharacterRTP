import { sdfPart, tube } from '../primitives.js';
import { sternumBounds } from './shoulder.js';
import { vertebraParams } from './vertebra.js';

/**
 * Hrudní koš: 12 párů žeber, žeberní chrupavky a hrudní kost.
 *
 * Žebra 1–7 (pravá) se chrupavkou připojují přímo k hrudní kosti,
 * 8–10 (nepravá) se chrupavkou připojují k chrupavce žebra nad sebou
 * a tvoří žeberní oblouk, 11–12 (volná) končí volně v boku.
 * Každé žebro začíná hlavičkou u těla hrudního obratle stejného čísla,
 * vede přes konec příčného výběžku (hrbolek žebra), za ním se ohýbá dozadu
 * (úhel žebra) a obloukem jde kolem hrudníku dopředu a šikmo dolů.
 *
 * Tvar průřezu hrudníku a sklon žeber se liší podle postavy (RIB_PROFILES):
 * ženy mají hrudník menší a hrudní kost kratší, u šestiletého dítěte jsou
 * žebra víc vodorovná a hrudník je kulatější (předozadně hlubší vůči šířce).
 * Šířka a hloubka hrudníku se berou z posuvníků postavy.
 */
export const RIB_PROFILES = {
  male: { drop: 1, round: 1, sternum: 1 },
  female: { drop: 1.05, round: 1, sternum: 0.9 },
  child6: { drop: 0.72, round: 1.12, sternum: 0.92 },
};

// Šířka hrudníku u jednotlivých žeber vůči nejširšímu místu (8.–9. žebro).
const WIDTH = [0.42, 0.6, 0.72, 0.8, 0.87, 0.93, 0.97, 1.0, 1.0, 0.98, 0.93, 0.85];
// Kde kostěné žebro končí (úhel od předu, °): dolní žebra končí víc v boku.
const END = [28, 36, 40, 44, 48, 52, 56, 62, 68, 76, 96, 112];
// O kolik je konec kostěného žebra níž než úpon chrupavky na hrudní kosti (mm).
const CART_RISE = [-12, 0, 8, 16, 26, 38, 52];
// Úpony žeber 1–7 na hrudní kosti (mm pod jugulární jamkou, muž).
const STERNAL = [15, 50, 68, 88, 108, 128, 148];

/**
 * @param spine díly páteře (vertToWorld, mmScale)
 * @param mm2m měřítko postavy (m na mm)
 * @param notchY výška jugulární jamky (m), zF přední plocha hrudníku (m)
 * @param halfWidth polovina šířky kostěného hrudníku (m)
 */
export function buildThorax({ spine, mm2m, notchY, zF, halfWidth, profile = RIB_PROFILES.male }) {
  const parts = [];
  const mm = (v) => v * mm2m;
  // ---------- Hrudní kost ----------
  const sk = profile.sternum;
  const st = { mw: 27, mh: 50 * sk, bw1: 13, bw2: 16, bh: 100 * sk, xh: 40 * sk, t: 6 };
  const tilt = (-20 * Math.PI) / 180; // dolní konec víc vpředu
  const stC = [0, notchY, zF - mm(st.t + 2)];
  parts.push(sdfPart('Hrudni_kost', 'sternum', stC, mm2m, st, sternumBounds(st), tilt));
  const cr = Math.cos(tilt), sr = Math.sin(tilt);
  const sternumToWorld = (x, y, z) => [stC[0] + mm(x), stC[1] + mm(y * cr - z * sr), stC[2] + mm(y * sr + z * cr)];
  const halfW = (yl) => (yl > -st.mh ? st.mw + (st.mw * 0.62 - st.mw) * (-yl / st.mh) : st.bw1 + (st.bw2 - st.bw1) * ((-yl - st.mh) / st.bh));

  // ---------- Žebra a chrupavky ----------
  const cart = {}; // chrupavky po stranách: body pro napojení dolních žeber
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    for (let k = 1; k <= 12; k++) {
      const vi = 6 + k; // index obratle Th_k
      const p = vertebraParams(vi);
      const head = spine.vertToWorld(vi, s * (p.bw + 1), p.bh * 0.6, -p.bd * 0.55);
      const tub = spine.vertToWorld(vi, s * (p.tx - 1), p.ty, -p.bd - p.pl + 1 + p.tz + p.tt2 + 2);
      // Elipsa průřezu hrudníku v rovině žebra.
      const W = halfWidth * WIDTH[k - 1];
      const zBack = tub[2] - mm(14);
      let att = null, zFront;
      if (k <= 7) {
        const yl = -STERNAL[k - 1] * sk;
        att = sternumToWorld(s * (halfW(yl) + 1), yl, 0);
        zFront = att[2] + mm(4);
      } else {
        zFront = sternumToWorld(0, -(st.mh + st.bh), 0)[2] + mm(10 - 6 * (k - 8));
      }
      const depth = (zFront - zBack) * Math.min(1.15, profile.round);
      const zc = zBack + depth / 2, D = depth / 2;
      const phT = Math.PI - Math.asin(Math.min(0.95, Math.abs(tub[0]) / W));
      const phE = (END[k - 1] * Math.PI) / 180;
      // Výška konce kostěného žebra.
      let yEnd;
      if (k <= 7) yEnd = att[1] - mm(CART_RISE[k - 1]) * profile.drop;
      else if (k <= 10) yEnd = cart.last[s].end[1] - mm(12 + 8 * (k - 8)) * profile.drop;
      else yEnd = tub[1] - mm(k === 11 ? 50 : 38) * profile.drop;
      // Dítě: pravá žebra víc vodorovná (konec blíž výšce hrbolku).
      if (k <= 7 && profile.drop !== 1) yEnd = tub[1] + (yEnd - tub[1]) * profile.drop;
      const ctrl = [head, tub];
      const radii = [mm(5.5), mm(5)];
      const N = 7;
      for (let j = 0; j <= N; j++) {
        const u = j / N;
        const ph = phT + (phE - phT) * u;
        const yy = tub[1] + (yEnd - tub[1]) * Math.pow(u, 1.25);
        const pt = [s * W * Math.sin(ph), yy, zc + D * Math.cos(ph)];
        if (j === 0) { pt[0] = s * Math.max(Math.abs(pt[0]), Math.abs(tub[0]) + mm(8)); pt[2] = Math.min(pt[2], tub[2] - mm(8)); }
        ctrl.push(pt);
        const r = k === 1 ? 5.5 : k >= 11 ? 4.2 - 1.8 * u : 4.8 - 0.4 * u;
        radii.push(mm(r));
      }
      parts.push(tube(`Zebro_${k}_${side}`, ctrl, radii));
      const end = ctrl[ctrl.length - 1];
      // Chrupavka.
      const dir = [0, 1, 2].map((i) => end[i] - ctrl[ctrl.length - 2][i]);
      const dl = Math.hypot(...dir);
      const ahead = end.map((v, i) => v + (dir[i] / dl) * mm(12));
      let cpts;
      if (k <= 7) {
        const mid = [end[0] * 0.45 + att[0] * 0.55, end[1] * 0.35 + att[1] * 0.65, Math.max(end[2], att[2]) + mm(2)];
        cpts = [end, ahead, mid, att];
      } else if (k <= 10) {
        // Napojení na chrupavku žebra nad sebou (žeberní oblouk).
        const up = cart.last[s].pts;
        const j = up[Math.min(up.length - 1, 1)];
        const join = [j[0] * 0.6 + up[up.length - 1][0] * 0.4, j[1] * 0.6 + up[up.length - 1][1] * 0.4 - mm(6), j[2] * 0.6 + up[up.length - 1][2] * 0.4];
        const mid = [ahead[0] * 0.5 + join[0] * 0.5, ahead[1] * 0.5 + join[1] * 0.5 - mm(4), Math.max(ahead[2], join[2])];
        cpts = [end, ahead, mid, join];
      } else {
        cpts = [end, ahead]; // volná žebra: jen krátký chrupavčitý konec
      }
      const cr0 = k === 1 ? 6 : k >= 11 ? 2.4 : 4.4;
      parts.push(tube(`Chrupavka_${k}_${side}`, cpts, cpts.map((_, i) => mm(cr0 - (k >= 11 ? 0.8 : 0) * i / cpts.length))));
      cart.last = cart.last || {};
      cart.last[s] = { end, pts: cpts };
    }
  }
  return { parts, sternumToWorld, sternum: st };
}
