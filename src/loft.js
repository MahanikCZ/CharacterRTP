/**
 * „Loft“: organický tvar kosti z průřezů podél osy. Každý průřez je elipsa
 * upravená několika tvarovými parametry (trojúhelníkovost, zářez, hrbol).
 * Mezi průřezy se parametry plynule interpolují (Catmull-Rom), takže kost
 * nemá zlomy. Stejné funkce používá síť pro náhled i vzdálenostní pole
 * pro retopologii, takže obě sedí přesně na sebe. Bez Three.js.
 */
const KEYS = ['w', 'd', 'cx', 'cz', 'tri', 'notch', 'tub'];

/** Parametry průřezu v místě t (interpolace mezi body tabulky). */
export function sectionAt(stations, t) {
  const n = stations.length;
  if (t <= stations[0].t) return stations[0];
  if (t >= stations[n - 1].t) return stations[n - 1];
  let i = 0;
  while (stations[i + 1].t < t) i++;
  const p0 = stations[Math.max(0, i - 1)], p1 = stations[i], p2 = stations[i + 1], p3 = stations[Math.min(n - 1, i + 2)];
  const u = (t - p1.t) / (p2.t - p1.t);
  const out = { t };
  for (const k of KEYS) {
    // Catmull-Rom: hladká křivka procházející body tabulky.
    const a = p0[k], b = p1[k], c = p2[k], d = p3[k];
    out[k] = 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  }
  return out;
}

const gauss = (x, s) => Math.exp(-(x * x) / (2 * s * s));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Poloměr průřezu ve směru phi (0 = do strany ven, PI/2 = dopředu).
 * Výsledek je v jednotkách délky kosti (násob L).
 */
export function radiusAt(s, phi) {
  const ell = (s.w * s.d) / Math.hypot(s.d * Math.cos(phi), s.w * Math.sin(phi));
  const front = wrap(phi - Math.PI / 2), back = wrap(phi + Math.PI / 2);
  const mod = 1 + s.tri * Math.cos(3 * front) + s.tub * gauss(front, 0.35) - s.notch * gauss(back, 0.3);
  return ell * mod;
}

/** Délka osy loftu (poslední průřez může být za t = 1, např. kotník). */
export const tMax = (stations) => stations[stations.length - 1].t;
