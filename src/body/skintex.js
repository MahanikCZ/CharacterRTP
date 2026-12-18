// Generátor textur kůže: barva (albedo), drsnost (lesk) a póry (normálová mapa)
// pro hlavu a tělo. Barva se počítá z „biologie“: množství pigmentu (melanin)
// a prokrvení (hemoglobin), které pohlcují světlo různě v červené, zelené a
// modré. Oblasti obličeje (tools/face/gnm/build_skin_maps.py) a šumy na povrchu
// (build_skin_noise.py) určují, kde je kůže červenější, tmavší, kde jsou pihy.
// Stavy (podrážděná, prochladlá, unavená…) jsou stejné výpočty jako v shaderu
// pro Godot, tady se zapečou do textury pro náhled a export.
import * as THREE from 'three';
import h1 from '../assets/skin/head_regions_1.png?url';
import h2 from '../assets/skin/head_regions_2.png?url';
import h3 from '../assets/skin/head_regions_3.png?url';
import b1 from '../assets/skin/body_regions_1.png?url';
import b2 from '../assets/skin/body_regions_2.png?url';
import hn1 from '../assets/skin/head_noise_1.png?url';
import hn2 from '../assets/skin/head_noise_2.png?url';
import bn1 from '../assets/skin/body_noise_1.png?url';
import bn2 from '../assets/skin/body_noise_2.png?url';
import hw1 from '../assets/skin/head_wrinkles_1.png?url';
import hw2 from '../assets/skin/head_wrinkles_2.png?url';
import hd from '../assets/skin/head_detail.png?url';
import hr from '../assets/skin/hand_regions.png?url';
import hnr1 from '../assets/skin/hand_noise_1.png?url';
import hnr2 from '../assets/skin/hand_noise_2.png?url';
import hwr from '../assets/skin/hand_wrinkles.png?url';

export const N = 2048;
// Model barvy: odraz W·exp(−(M(m)·SM + h·SH + d·SD)) v lineárním RGB. Barevná
// složka melaninu se u tmavé kůže nasycuje a přibývá neutrální tmavost
// (MSAT, MGREY: dolaďeno podle běžných stupnic odstínů pleti).
const W = [0.95, 0.86, 0.78];
const SM = [0.95, 1.349, 1.9475]; // melanin (víc pohlcuje modrou)
const SH = [0.04, 0.55, 0.42];    // okysličená krev (zčervená)
const MSAT = 1.15, MGREY = 1.05;
/** Hloubka vrásek ve výškové mapě (póry mají kolem 0,8); stejná hodnota je v shaderu pro Godot. */
export const WRINKLE_DEPTH = 5;
/** Hloubka žlábku pod nosem (filtrum) ve výškové mapě. */
const PHILTRUM_DEPTH = 3.5;
/** Hloubka vrásek a rýh na rukou (textura rukou má jiné měřítko než obličej). */
const HAND_WRINKLE_DEPTH = 1.8;
const SD = [0.22, 0.42, 0.18];
const CAROTENE = [1, 0.985, 0.88]; // žlutavý nádech (karoten, bilirubin), bez něj je kůže moc růžová    // odkysličená krev (namodralé kruhy pod očima, modřiny)

/** Odstíny kůže (melanin) pro volbu v editoru, od nejsvětlejší. */
export const SKIN_TONES = [
  { value: 'auto', label: 'Podle původu (rysů obličeje)' },
  { value: '0.04', label: 'Velmi světlá (porcelánová)' }, { value: '0.1', label: 'Světlá' },
  { value: '0.18', label: 'Světlá, snědší' }, { value: '0.3', label: 'Středně snědá' },
  { value: '0.45', label: 'Snědá (Středomoří, Blízký východ)' }, { value: '0.75', label: 'Světle hnědá' },
  { value: '1.1', label: 'Hnědá' }, { value: '1.6', label: 'Tmavě hnědá' }, { value: '2.2', label: 'Velmi tmavá' },
];
const AUTO_TONE = { WHITE: 0.12, ASIAN: 0.3, MIDDLE_EASTERN: 0.45, BLACK: 1.5 };

/** Stavy kůže (presety), každý je sada posuvníků stavu 0–1. */
export const SKIN_STATES = {
  fresh: { label: 'Čistá, svěží', s: {} },
  irritated: { label: 'Podrážděná (zarudlý nos a tváře)', s: { red: 1 } },
  cold: { label: 'Prochladlá (červený nos, uši, bledost)', s: { cold: 1 } },
  blush: { label: 'Červenání (stud, rozpaky)', s: { blush: 1 } },
  tired: { label: 'Unavená (kruhy pod očima, bledá)', s: { tired: 1 } },
  sick: { label: 'Nemocná (bledá, nažloutlá)', s: { sick: 1, tired: 0.5 } },
  sweaty: { label: 'Zpocená (lesk)', s: { sweat: 1, red: 0.3 } },
  drunk: { label: 'Opilá / rozpálená (celkově zrudlá)', s: { red: 0.6, blush: 0.6, sweat: 0.4 } },
};

/**
 * Vrásky z mimiky pro jednotlivé výrazy: zdvižené obočí, zamračení, úsměv (0–1).
 * Stejná tabulka je ve skriptu pro Godot (postava_kuze.gd).
 */
export const EXPR_WRINKLES = {
  happy: { smile: 0.7 }, smile_wide: { smile: 1 }, surprise: { raise: 1 }, snarl: { frown: 0.7, smile: 0.4 },
  disgust: { frown: 0.8, smile: 0.3 }, corners_down: { frown: 0.4, raise: 0.4 }, squint: { smile: 0.8, frown: 0.3 },
  wink_left: { smile: 0.5 }, wink_right: { smile: 0.5 }, compress_face: { frown: 1, smile: 0.6 }, stretch_face: { raise: 0.8 },
};

// ---------- načtení map ----------
let maps = null, loading = null;
const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function pixels(url) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(await img(url), 0, 0, N, N);
  return x.getImageData(0, 0, N, N).data;
}
/** Načte mapy (jednou); onReady se zavolá, až jsou připravené. */
export function skinMapsReady(onReady) {
  if (maps) return true;
  if (!loading) loading = Promise.all([h1, h2, h3, b1, b2, hn1, hn2, bn1, bn2, hw1, hw2, hd, hr, hnr1, hnr2, hwr].map(pixels)).then((a) => {
    maps = { head: { r: [a[0], a[1], a[2]], n: [a[5], a[6]], w: [a[9], a[10]], d: a[11] },
      hands: { r: [a[12]], n: [a[13], a[14]], hw: a[15] }, body: { r: [a[3], a[4]], n: [a[7], a[8]] } };
    onReady?.();
  });
  return false;
}

// ---------- póry a vrásky (výšková mapa → normálová mapa) ----------
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function poreHeight(cell, depthOf, seed) {
  const hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    let d1 = 1e9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j;
      const px = (gx + hash(gx, gy, seed)) * cell, py = (gy + hash(gy, gx, seed + 1)) * cell;
      const d = (px - x) ** 2 + (py - y) ** 2; if (d < d1) d1 = d;
    }
    const r = Math.sqrt(d1) / cell;
    // důlek póru + jemná zrnitost
    hgt[y * N + x] = (-Math.exp(-r * r * 9) + 0.12 * (hash(x, y, seed + 7) - 0.5)) * depthOf(x, y);
  }
  return hgt;
}
function heightToNormal(hgt, strength) {
  const out = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = (hgt[y * N + Math.min(N - 1, x + 1)] - hgt[y * N + Math.max(0, x - 1)]) * strength;
    const dy = (hgt[Math.min(N - 1, y + 1) * N + x] - hgt[Math.max(0, y - 1) * N + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    // glTF: osa Y normálové mapy nahoru, řádek 0 je nahoře → −dy
    out[4 * i] = 128 + 127 * (-dx / l); out[4 * i + 1] = 128 + 127 * (dy / l); out[4 * i + 2] = 128 + 127 * (1 / l); out[4 * i + 3] = 255;
  }
  return out;
}
// póry jako výška (nezávisí na nastavení, počítají se jednou)
let pores = null;
function poreMaps() {
  if (pores) return pores;
  const r = maps.head.r, ch = (a, i, k) => a[4 * i + k] / 255;
  // hlava: nos a tváře výraznější póry, rty a víčka hladké
  const headDepth = (x, y) => { const i = y * N + x; return 1 + 0.9 * ch(r[0], i, 0) + 0.4 * ch(r[0], i, 1) - 0.8 * ch(r[0], i, 2) - 0.6 * ch(r[1], i, 1); };
  const scaled = (h, k) => { for (let i = 0; i < h.length; i++) h[i] *= k; return h; };
  pores = {
    head: scaled(poreHeight(6.4, headDepth, 11), 0.45), body: scaled(poreHeight(4.4, () => 0.6, 23), 0.5),
    hands: scaled(poreHeight(3.2, () => 0.6, 37), 0.4), // ruce mají vlastní UV, asi 3,5 px na mm
  };
  return pores;
}

// ---------- barva a drsnost ----------
const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
/**
 * o: { tone ('auto' | číslo), toneFine, blood, freckles, moles, ageSpots, age, oil, eth, state: {red, cold, blush, tired, sick, sweat} }
 * wrinkles: vrásky věkem (0–2) a zvlášť wrFore, wrEyes, wrMouth; expr: vrásky z mimiky {raise, frown, smile}.
 * Vrací { albedo, rough, normal } (Uint8ClampedArray RGBA N×N) pro 'head' nebo 'body'.
 */
function paint(part, o) {
  const R = maps[part].r, Nn = maps[part].n, head = part === 'head', hands = part === 'hands';
  const m0 = (o.tone === 'auto' ? AUTO_TONE[o.eth] ?? 0.12 : Number(o.tone)) * (1 + (o.toneFine ?? 0));
  const h0 = 0.25 + 0.35 * (o.blood ?? 0.5);
  const st = o.state ?? {};
  const red = st.red ?? 0, cold = st.cold ?? 0, blush = st.blush ?? 0, tired = st.tired ?? 0, sick = st.sick ?? 0, sweat = st.sweat ?? 0;
  const ageK = Math.max(0, ((o.age ?? 30) - 40) / 40) * (o.ageSpots ?? 1);
  const albedo = new Uint8ClampedArray(N * N * 4), rough = new Uint8ClampedArray(N * N * 4);
  const lum = 1 - 0.12 * sick - 0.05 * cold;
  // vrásky: věkem (od 25 let přibývají) a z mimiky; výška rýh se přičte k pórům
  const ageW = Math.min(1.3, Math.max(0, ((o.age ?? 30) - 25) / 45) ** 1.2) * (o.wrinkles ?? 1);
  const wF = ageW * (o.wrFore ?? 1), wE = ageW * (o.wrEyes ?? 1), wM = ageW * (o.wrMouth ?? 1);
  const ex = o.expr ?? {}, eR = ex.raise ?? 0, eF = ex.frown ?? 0, eS = ex.smile ?? 0;
  const Hw = maps[part].hw, wH = (0.45 + ageW) * (o.wrHands ?? 1); // vrásky nad klouby má každý, s věkem přibývají
  const Wm = maps[part].w, Dm = maps[part].d, hgt = Float32Array.from(poreMaps()[part]);
  const phil = (o.philtrum ?? 1) * PHILTRUM_DEPTH;
  for (let i = 0; i < N * N; i++) {
    const c = (a, k) => a[4 * i + k] / 255;
    const mott = c(Nn[0], 0) - 0.5, ff = c(Nn[0], 1), fr = c(Nn[0], 2), mf = c(Nn[1], 0), mr = c(Nn[1], 1), as = c(Nn[1], 2);
    let m = m0 * (1 + 0.12 * mott), h = h0 * (1 + 0.25 * mott), d = 0.02;
    let rgh = 0.52;
    // pihy (víc na nose a tvářích), znaménka, stařecké skvrny
    const fW = head ? 0.35 + 0.65 * Math.max(c(R[0], 0), c(R[0], 1)) : 0.5;
    if (fr < (o.freckles ?? 0) * fW) m += ff * (0.25 + 0.6 * m0);
    if (mr < (o.moles ?? 0.3) * 0.5) m += mf * (1.2 + m0);
    m += ageK * as * (0.35 + 0.4 * m0);
    if (head) {
      const nose = c(R[0], 0), cheek = c(R[0], 1), lips = c(R[0], 2), under = c(R[1], 0), lids = c(R[1], 1), fore = c(R[1], 2);
      const ears = c(R[2], 0), chin = c(R[2], 1), tz = c(R[2], 2);
      h += 0.18 * cheek + 0.15 * nose + 0.2 * ears + 0.1 * lids + 0.06 * chin;
      h += lips * (0.85 + 0.3 * (o.blood ?? 0.5)); m *= 1 - (0.35 * lips) / (1 + m0);
      d += 0.08 * under + 0.05 * lids; m += 0.05 * under * (1 + m0);
      // stavy
      h += red * (0.65 * nose + 0.45 * cheek + 0.2 * chin + 0.2 * lids + 0.08);
      h += cold * (0.7 * nose + 0.55 * ears + 0.3 * cheek);
      h += blush * (0.5 * cheek + 0.2 * ears + 0.12 * nose);
      d += tired * (0.35 * under + 0.12 * lids); h += tired * 0.15 * lids;
      rgh -= 0.14 * (o.oil ?? 0.5) * tz + 0.18 * lips;
      rgh -= sweat * (0.18 + 0.15 * tz + 0.1 * fore);
    } else if (hands) {
      // ruce: nehty, světlejší dlaň (méně pigmentu, hlavně u tmavé pleti), tmavší klouby
      const nails = c(R[0], 0), palm = c(R[0], 1), kn = c(R[0], 2);
      m *= (1 - 0.7 * nails) * (1 - 0.55 * palm); h += nails * 0.35 + palm * 0.12;
      m += kn * 0.12 * (0.3 + m0); h += kn * 0.06;
      h += red * 0.05 + blush * 0.03 + cold * 0.25; rgh -= 0.25 * nails;
      rgh -= sweat * 0.25 * (0.5 + palm);
    } else {
      const are = c(R[0], 0), nails = c(R[0], 1), crotch = c(R[0], 2), joints = c(R[1], 0);
      m += are * (0.35 + 0.5 * m0); h += are * 0.45;
      m *= 1 - 0.7 * nails; h += nails * 0.35;
      m += crotch * 0.25 * (0.3 + m0); m += joints * 0.12 * (0.3 + m0); h += joints * 0.1;
      h += red * 0.05 + blush * 0.03; rgh -= 0.25 * nails;
      rgh -= sweat * 0.18;
    }
    h *= 1 - 0.3 * sick - 0.15 * tired - 0.2 * cold * (head ? 0 : 1);
    let cav = 1;
    if (Dm) { const p = (Dm[4 * i] / 255 - 0.5) * 2; if (p) hgt[i] += phil * p; }
    if (Hw) {
      // klouby prstů s věkem, rýhy v dlani a na zápěstí má každý (s věkem jen trochu hlubší)
      const g = 1.6 * wH * c(Hw, 0) + (0.55 + 0.45 * Math.min(1, ageW)) * (c(Hw, 1) + 0.8 * c(Hw, 2));
      if (g > 0) { const gc = Math.min(1, g); hgt[i] -= HAND_WRINKLE_DEPTH * g; cav = 1 - 0.1 * gc; rgh += 0.04 * gc; }
    }
    if (Wm) {
      const g = wF * c(Wm[0], 0) + wE * c(Wm[0], 1) + wM * c(Wm[0], 2) + eR * c(Wm[1], 0) + eF * c(Wm[1], 1) + eS * c(Wm[1], 2);
      if (g > 0) { const gc = Math.min(1, g); hgt[i] -= WRINKLE_DEPTH * g; cav = 1 - 0.08 * gc; rgh += 0.04 * gc; }
    }
    for (let k = 0; k < 3; k++) {
      let v = cav * W[k] * CAROTENE[k] * Math.exp(-((m / (1 + MSAT * m)) * SM[k] + MGREY * m + h * SH[k] + d * SD[k])) * lum;
      if (sick) v *= [1, 0.985, 0.92][k] ** sick; // nažloutlá
      albedo[4 * i + k] = 255 * lin2srgb(Math.min(1, v));
    }
    albedo[4 * i + 3] = 255;
    rough[4 * i] = 0; rough[4 * i + 1] = 255 * Math.max(0.15, Math.min(1, rgh)); rough[4 * i + 2] = 0; rough[4 * i + 3] = 255; // glTF: drsnost v zeleném kanálu
  }
  return { albedo, rough, normal: heightToNormal(hgt, 1) };
}

const toTexture = (data, srgb) => {
  const c = document.createElement('canvas'); c.width = c.height = N;
  c.getContext('2d').putImageData(new ImageData(data, N, N), 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
let last = { key: null, mats: null }, timer = null;
function build(o, key) {
  const mats = ['body', 'head', 'hands'].map((part) => {
    const { albedo, rough, normal } = paint(part, o);
    return new THREE.MeshStandardMaterial({
      name: { body: 'Kuze_telo', head: 'Kuze_hlava', hands: 'Kuze_ruce' }[part],
      map: toTexture(albedo, true), roughnessMap: toTexture(rough, false), normalMap: toTexture(normal, false),
      roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.6, 0.6),
    });
  });
  if (last.mats) for (const m of last.mats) { m.map.dispose(); m.roughnessMap.dispose(); m.normalMap.dispose(); m.dispose(); }
  last = { key, mats };
  return mats;
}
/**
 * Materiály [tělo, hlava] s vygenerovanými texturami. Výpočet trvá i několik
 * sekund, proto se při posouvání posuvníků spustí až po chvíli klidu (onReady)
 * a do té doby se vrací poslední hotové materiály. now = počítat hned (export).
 */
export function skinMaterials(o, onReady, now = false) {
  if (!maps) return null;
  const key = JSON.stringify(o);
  if (last.key === key) return last.mats;
  clearTimeout(timer);
  if (now || !last.mats) return build(o, key);
  timer = setTimeout(() => { build(o, key); onReady?.(); }, 350);
  return last.mats;
}
